-- EDUAI complete data model for Supabase

create extension if not exists "pgcrypto";

do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type app_role as enum ('student', 'teacher', 'admin');
  end if;

  if not exists (select 1 from pg_type where typname = 'thread_kind') then
    create type thread_kind as enum ('ai', 'direct', 'class');
  end if;

  if not exists (select 1 from pg_type where typname = 'submission_status') then
    create type submission_status as enum ('draft', 'submitted', 'graded', 'late');
  end if;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  first_name text not null default '',
  last_name text not null default '',
  role app_role not null default 'student',
  grade text,
  section text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_birthdays (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  teacher_id uuid references public.profiles(id) on delete set null,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.course_members (
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role app_role not null,
  joined_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  kind thread_kind not null default 'ai',
  title text not null default 'Nueva conversación',
  owner_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid references public.chat_threads(id) on delete set null,
  course_id uuid references public.courses(id) on delete set null,
  name text not null,
  mime_type text,
  size_bytes bigint,
  storage_path text,
  extracted_text text,
  analysis jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.class_lesson_materials (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  title text not null,
  source_filename text not null,
  extracted_text text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists class_lesson_materials_lookup_idx
  on public.class_lesson_materials (class_grade, class_section, is_active, created_at desc);

create table if not exists public.class_contents (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  term smallint not null check (term between 1 and 3),
  title text not null,
  instructions text not null default '',
  is_private boolean not null default false,
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  due_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.class_contents
  add column if not exists due_at timestamptz;

create table if not exists public.class_content_folders (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  term smallint not null check (term between 1 and 3),
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.class_contents
  add column if not exists folder_id uuid references public.class_content_folders(id) on delete set null;

create table if not exists public.class_content_files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.class_content_folders(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes >= 0),
  mime_type text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists class_content_folders_lookup_idx
  on public.class_content_folders (class_grade, class_section, term, created_at desc);

create index if not exists class_content_files_folder_idx
  on public.class_content_files (folder_id, created_at desc);

create index if not exists class_contents_folder_idx
  on public.class_contents (folder_id, created_at desc);

create index if not exists class_contents_lookup_idx
  on public.class_contents (class_grade, class_section, term, created_at desc);

create table if not exists public.class_content_activity (
  content_id uuid not null references public.class_contents(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz,
  response_text text,
  response_path text,
  response_name text,
  responded_at timestamptz,
  primary key (content_id, student_id),
  check (
    responded_at is null
    or nullif(btrim(response_text), '') is not null
    or response_path is not null
  )
);

create index if not exists class_content_activity_student_idx
  on public.class_content_activity (student_id, content_id);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  instructions text,
  due_at timestamptz,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  document_id uuid references public.documents(id) on delete set null,
  status submission_status not null default 'draft',
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  score numeric(5,2),
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.student_gradebooks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  grade text,
  section text,
  evaluations smallint[] not null default array[0, 0, 0]::smallint[],
  observation text not null default '',
  motivational_message text not null default '',
  updated_at timestamptz not null default now(),
  unique (teacher_id, student_id),
  check (array_length(evaluations, 1) = 3),
  check (evaluations <@ array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]::smallint[])
);

create table if not exists public.gradebook_activities (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  grade text not null,
  title text not null check (length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now()
);

create index if not exists gradebook_activities_teacher_grade_idx
  on public.gradebook_activities (teacher_id, grade, created_at desc);

create table if not exists public.student_activity_grades (
  activity_id uuid not null references public.gradebook_activities(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  score smallint check (score between 0 and 20),
  updated_at timestamptz not null default now(),
  primary key (activity_id, student_id)
);

create index if not exists student_activity_grades_student_idx
  on public.student_activity_grades (student_id, activity_id);

create table if not exists public.direct_conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.direct_participants (
  conversation_id uuid not null references public.direct_conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.direct_conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  document_id uuid references public.documents(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, first_name, last_name, role, grade, section)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce((new.raw_user_meta_data->>'role')::app_role, 'student'),
    nullif(new.raw_user_meta_data->>'grade', ''),
    nullif(new.raw_user_meta_data->>'section', '')
  )
  on conflict (id) do update set
    email = excluded.email,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    role = excluded.role,
    grade = excluded.grade,
    section = excluded.section;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.student_birthdays enable row level security;
alter table public.courses enable row level security;
alter table public.course_members enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.documents enable row level security;
alter table public.class_lesson_materials enable row level security;
alter table public.class_contents enable row level security;
alter table public.class_content_activity enable row level security;
alter table public.class_content_folders enable row level security;
alter table public.class_content_files enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.grades enable row level security;
alter table public.student_gradebooks enable row level security;
alter table public.gradebook_activities enable row level security;
alter table public.student_activity_grades enable row level security;
alter table public.direct_conversations enable row level security;
alter table public.direct_participants enable row level security;
alter table public.direct_messages enable row level security;

drop policy if exists "profiles_select" on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
drop policy if exists "student_birthdays_class_read" on public.student_birthdays;
drop policy if exists "student_birthdays_owner_manage" on public.student_birthdays;
drop policy if exists "ai_threads_owner" on public.chat_threads;
drop policy if exists "ai_messages_owner" on public.chat_messages;
drop policy if exists "documents_owner" on public.documents;
drop policy if exists "documents_conversation_participant" on public.documents;
drop policy if exists "lesson_materials_read_class" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_insert" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_update" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_delete" on public.class_lesson_materials;
drop policy if exists "class_contents_read" on public.class_contents;
drop policy if exists "class_contents_teacher_insert" on public.class_contents;
drop policy if exists "class_contents_teacher_update" on public.class_contents;
drop policy if exists "class_contents_teacher_delete" on public.class_contents;
drop policy if exists "class_content_folders_read" on public.class_content_folders;
drop policy if exists "class_content_folders_teacher_insert" on public.class_content_folders;
drop policy if exists "class_content_folders_teacher_update" on public.class_content_folders;
drop policy if exists "class_content_folders_teacher_delete" on public.class_content_folders;
drop policy if exists "class_content_files_read" on public.class_content_files;
drop policy if exists "class_content_files_teacher_insert" on public.class_content_files;
drop policy if exists "class_content_files_teacher_delete" on public.class_content_files;
drop policy if exists "class_content_activity_read" on public.class_content_activity;
drop policy if exists "class_content_activity_student_insert" on public.class_content_activity;
drop policy if exists "class_content_activity_student_update" on public.class_content_activity;
drop policy if exists "course_read" on public.courses;
drop policy if exists "course_members_read" on public.course_members;
drop policy if exists "assignments_members_read" on public.assignments;
drop policy if exists "assignments_visible" on public.assignments;
drop policy if exists "assignments_teacher_insert" on public.assignments;
drop policy if exists "assignments_teacher_update" on public.assignments;
drop policy if exists "submissions_owner" on public.submissions;
drop policy if exists "grades_read" on public.grades;
drop policy if exists "student_gradebooks_read" on public.student_gradebooks;
drop policy if exists "student_gradebooks_teacher_insert" on public.student_gradebooks;
drop policy if exists "student_gradebooks_teacher_update" on public.student_gradebooks;
drop policy if exists "student_gradebooks_teacher_delete" on public.student_gradebooks;
drop policy if exists "gradebook_activities_read" on public.gradebook_activities;
drop policy if exists "gradebook_activities_teacher_insert" on public.gradebook_activities;
drop policy if exists "gradebook_activities_teacher_delete" on public.gradebook_activities;
drop policy if exists "student_activity_grades_read" on public.student_activity_grades;
drop policy if exists "student_activity_grades_teacher_insert" on public.student_activity_grades;
drop policy if exists "student_activity_grades_teacher_update" on public.student_activity_grades;
drop policy if exists "student_activity_grades_teacher_delete" on public.student_activity_grades;
drop policy if exists "direct_participants_read" on public.direct_participants;
drop policy if exists "direct_conversation_members" on public.direct_conversations;
drop policy if exists "direct_messages_members" on public.direct_messages;
drop policy if exists "direct_messages_send" on public.direct_messages;
drop policy if exists "direct_conversation_insert" on public.direct_conversations;
drop policy if exists "direct_conversation_insert_select" on public.direct_conversations;
drop policy if exists "direct_participants_insert" on public.direct_participants;
drop policy if exists "course_teacher_insert" on public.courses;
drop policy if exists "course_teacher_update" on public.courses;
drop policy if exists "document_delete_own_folder" on storage.objects;
drop policy if exists "document_read_authenticated" on storage.objects;

create policy "profiles_select" on public.profiles for select using (true);
create policy "profiles_update" on public.profiles for update using (auth.uid() = id);
create policy "student_birthdays_class_read" on public.student_birthdays for select using (
  exists (
    select 1
    from public.profiles student
    join public.profiles viewer
      on viewer.id = auth.uid()
     and viewer.role = 'student'
     and viewer.grade = student.grade
     and viewer.section = student.section
    where student.id = student_birthdays.student_id
      and student.role = 'student'
  )
);
create policy "student_birthdays_owner_manage" on public.student_birthdays for all using (
  student_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
) with check (
  student_id = auth.uid()
  and birth_date <= current_date
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
);
grant select, insert, update, delete on public.student_birthdays to authenticated;

create policy "ai_threads_owner" on public.chat_threads for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "ai_messages_owner" on public.chat_messages for all using (
  exists (select 1 from public.chat_threads t where t.id = thread_id and t.owner_id = auth.uid())
) with check (
  exists (select 1 from public.chat_threads t where t.id = thread_id and t.owner_id = auth.uid())
);

create policy "documents_owner" on public.documents for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "lesson_materials_read_class" on public.class_lesson_materials for select using (
  auth.uid() = teacher_id or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'student'
      and p.grade = class_grade
      and p.section = class_section
  )
);
create policy "lesson_materials_teacher_insert" on public.class_lesson_materials for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  )
);
create policy "lesson_materials_teacher_update" on public.class_lesson_materials for update using (
  auth.uid() = teacher_id
) with check (auth.uid() = teacher_id);
create policy "lesson_materials_teacher_delete" on public.class_lesson_materials for delete using (
  auth.uid() = teacher_id
);
create policy "class_contents_read" on public.class_contents for select using (
  auth.uid() = teacher_id or (
    not is_private and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.role = 'student'
        and p.grade = class_grade
        and p.section = class_section
    )
  )
);
create policy "class_contents_teacher_insert" on public.class_contents for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  ) and (
    folder_id is null or exists (
      select 1 from public.class_content_folders f
      where f.id = folder_id
        and f.teacher_id = auth.uid()
        and f.class_grade = class_contents.class_grade
        and f.class_section = class_contents.class_section
        and f.term = class_contents.term
    )
  )
);
create policy "class_contents_teacher_update" on public.class_contents for update using (
  auth.uid() = teacher_id
) with check (
  auth.uid() = teacher_id and (
    folder_id is null or exists (
      select 1 from public.class_content_folders f
      where f.id = folder_id
        and f.teacher_id = auth.uid()
        and f.class_grade = class_contents.class_grade
        and f.class_section = class_contents.class_section
        and f.term = class_contents.term
    )
  )
);
create policy "class_contents_teacher_delete" on public.class_contents for delete using (
  auth.uid() = teacher_id
);
grant select, insert, update, delete on public.class_contents to authenticated;

create policy "class_content_folders_read" on public.class_content_folders for select using (
  auth.uid() = teacher_id or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'student'
      and p.grade = class_grade
      and p.section = class_section
  )
);
create policy "class_content_folders_teacher_insert" on public.class_content_folders for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  )
);
create policy "class_content_folders_teacher_update" on public.class_content_folders for update using (
  auth.uid() = teacher_id
) with check (auth.uid() = teacher_id);
create policy "class_content_folders_teacher_delete" on public.class_content_folders for delete using (
  auth.uid() = teacher_id
);
grant select, insert, update, delete on public.class_content_folders to authenticated;

create policy "class_content_files_read" on public.class_content_files for select using (
  auth.uid() = teacher_id or exists (
    select 1
    from public.class_content_folders f
    join public.profiles p
      on p.id = auth.uid()
     and p.role = 'student'
     and p.grade = f.class_grade
     and p.section = f.class_section
    where f.id = folder_id and f.teacher_id = class_content_files.teacher_id
  )
);
create policy "class_content_files_teacher_insert" on public.class_content_files for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.class_content_folders f
    join public.profiles p on p.id = auth.uid() and p.role = 'teacher'
    where f.id = folder_id and f.teacher_id = auth.uid()
  )
);
create policy "class_content_files_teacher_delete" on public.class_content_files for delete using (
  auth.uid() = teacher_id
);
grant select, insert, delete on public.class_content_files to authenticated;

create policy "class_content_activity_read" on public.class_content_activity for select using (
  student_id = auth.uid() or exists (
    select 1 from public.class_contents c
    where c.id = content_id and c.teacher_id = auth.uid()
  )
);
create policy "class_content_activity_student_insert" on public.class_content_activity for insert with check (
  student_id = auth.uid() and exists (
    select 1
    from public.class_contents c
    join public.profiles p
      on p.id = auth.uid()
     and p.role = 'student'
     and p.grade = c.class_grade
     and p.section = c.class_section
    where c.id = content_id and not c.is_private
  )
);
create policy "class_content_activity_student_update" on public.class_content_activity for update using (
  student_id = auth.uid() and exists (
    select 1
    from public.class_contents c
    join public.profiles p
      on p.id = auth.uid()
     and p.role = 'student'
     and p.grade = c.class_grade
     and p.section = c.class_section
    where c.id = content_id and not c.is_private
  )
) with check (
  student_id = auth.uid() and exists (
    select 1
    from public.class_contents c
    join public.profiles p
      on p.id = auth.uid()
     and p.role = 'student'
     and p.grade = c.class_grade
     and p.section = c.class_section
    where c.id = content_id and not c.is_private
  )
);
grant select, insert, update on public.class_content_activity to authenticated;

create policy "course_read" on public.courses for select using (
  auth.uid() = teacher_id or
  exists (select 1 from public.course_members m where m.course_id = id and m.user_id = auth.uid())
);
create policy "course_members_read" on public.course_members for select using (user_id = auth.uid());

create policy "assignments_members_read" on public.assignments for select using (
  exists (select 1 from public.course_members m where m.course_id = assignments.course_id and m.user_id = auth.uid())
);
create policy "assignments_visible" on public.assignments for select using (
  published = true or auth.uid() = teacher_id
);
create policy "assignments_teacher_insert" on public.assignments for insert with check (
  auth.uid() = teacher_id
);
create policy "assignments_teacher_update" on public.assignments for update using (
  auth.uid() = teacher_id
) with check (
  auth.uid() = teacher_id
);
create policy "submissions_owner" on public.submissions for all using (
  auth.uid() = student_id or auth.uid() = (select teacher_id from public.assignments a where a.id = assignment_id)
) with check (auth.uid() = student_id);
create policy "grades_read" on public.grades for select using (auth.uid() = student_id or auth.uid() = teacher_id);
create policy "student_gradebooks_read" on public.student_gradebooks for select using (
  auth.uid() = teacher_id or auth.uid() = student_id
);
create policy "student_gradebooks_teacher_insert" on public.student_gradebooks for insert with check (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
  and exists (
    select 1 from public.profiles s
    where s.id = student_id
      and s.role = 'student'
      and s.grade is not distinct from student_gradebooks.grade
      and s.section is not distinct from student_gradebooks.section
  )
);
create policy "student_gradebooks_teacher_update" on public.student_gradebooks for update using (
  auth.uid() = teacher_id
) with check (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
  and exists (
    select 1 from public.profiles s
    where s.id = student_id
      and s.role = 'student'
      and s.grade is not distinct from student_gradebooks.grade
      and s.section is not distinct from student_gradebooks.section
  )
);
create policy "student_gradebooks_teacher_delete" on public.student_gradebooks for delete using (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
);
grant select, insert, update, delete on public.student_gradebooks to authenticated;

create policy "gradebook_activities_read" on public.gradebook_activities for select using (
  auth.uid() = teacher_id or exists (
    select 1 from public.profiles s
    where s.id = auth.uid()
      and s.role = 'student'
      and s.grade = gradebook_activities.grade
  )
);

create policy "gradebook_activities_teacher_insert" on public.gradebook_activities for insert with check (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
);

create policy "gradebook_activities_teacher_delete" on public.gradebook_activities for delete using (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
);

create policy "student_activity_grades_read" on public.student_activity_grades for select using (
  auth.uid() = teacher_id or auth.uid() = student_id
);

create policy "student_activity_grades_teacher_insert" on public.student_activity_grades for insert with check (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
  and exists (
    select 1
    from public.gradebook_activities a
    join public.profiles s on s.id = student_activity_grades.student_id and s.role = 'student' and s.grade = a.grade
    where a.id = student_activity_grades.activity_id and a.teacher_id = auth.uid()
  )
);

create policy "student_activity_grades_teacher_update" on public.student_activity_grades for update using (
  auth.uid() = teacher_id
) with check (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
  and exists (
    select 1
    from public.gradebook_activities a
    join public.profiles s on s.id = student_activity_grades.student_id and s.role = 'student' and s.grade = a.grade
    where a.id = student_activity_grades.activity_id and a.teacher_id = auth.uid()
  )
);

create policy "student_activity_grades_teacher_delete" on public.student_activity_grades for delete using (
  auth.uid() = teacher_id
  and exists (select 1 from public.profiles t where t.id = auth.uid() and t.role = 'teacher')
);

grant select, insert, delete on public.gradebook_activities to authenticated;
grant select, insert, update, delete on public.student_activity_grades to authenticated;

create policy "direct_participants_read" on public.direct_participants for select using (auth.uid() is not null);
create policy "direct_conversation_members" on public.direct_conversations for select using (
  exists (select 1 from public.direct_participants p where p.conversation_id = id and p.user_id = auth.uid())
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);
create policy "direct_messages_members" on public.direct_messages for select using (
  exists (select 1 from public.direct_participants p where p.conversation_id = direct_messages.conversation_id and p.user_id = auth.uid())
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = direct_messages.conversation_id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = direct_messages.conversation_id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);
create policy "direct_messages_send" on public.direct_messages for insert with check (
  auth.uid() = sender_id and exists (
    select 1 from public.direct_participants p
    where p.conversation_id = direct_messages.conversation_id and p.user_id = auth.uid()
  )
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = direct_messages.conversation_id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = direct_messages.conversation_id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);
create policy "direct_conversation_insert" on public.direct_conversations for insert with check (
  auth.uid() is not null
  and not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
);
create policy "direct_conversation_insert_select" on public.direct_conversations
for select using (auth.uid() is not null);
create policy "direct_participants_insert" on public.direct_participants for insert with check (
  auth.uid() is not null
  and not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
);

create policy "documents_conversation_participant" on public.documents for select using (
  exists (
    select 1
    from public.direct_messages dm
    join public.direct_participants dp on dp.conversation_id = dm.conversation_id
    where dm.document_id = documents.id
      and dp.user_id = auth.uid()
  )
);

insert into storage.buckets (id, name, public)
values ('eduai-documents', 'eduai-documents', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('class-content', 'class-content', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('class-submissions', 'class-submissions', false)
on conflict (id) do update set public = false;

drop policy if exists "document_upload_own_folder" on storage.objects;
drop policy if exists "document_read_own_folder" on storage.objects;
drop policy if exists "document_read_conversation_participant" on storage.objects;
drop policy if exists "document_delete_own_folder" on storage.objects;
drop policy if exists "class_content_storage_read" on storage.objects;
drop policy if exists "class_content_storage_insert" on storage.objects;
drop policy if exists "class_content_storage_delete" on storage.objects;
drop policy if exists "class_submission_storage_read" on storage.objects;
drop policy if exists "class_submission_storage_insert" on storage.objects;
drop policy if exists "class_submission_storage_delete" on storage.objects;

create policy "document_upload_own_folder" on storage.objects for insert
with check (bucket_id = 'eduai-documents' and (storage.foldername(storage.objects.name))[1] = auth.uid()::text);
create policy "document_read_own_folder" on storage.objects for select
using (bucket_id = 'eduai-documents' and (storage.foldername(storage.objects.name))[1] = auth.uid()::text);
create policy "document_read_conversation_participant" on storage.objects for select
using (
  bucket_id = 'eduai-documents' and exists (
    select 1
    from public.documents d
    join public.direct_messages dm on dm.document_id = d.id
    join public.direct_participants dp on dp.conversation_id = dm.conversation_id
    where d.storage_path = storage.objects.name
      and dp.user_id = auth.uid()
  )
);
create policy "document_delete_own_folder" on storage.objects for delete
using (bucket_id = 'eduai-documents' and (storage.foldername(storage.objects.name))[1] = auth.uid()::text);
create policy "class_content_storage_read" on storage.objects for select using (
  bucket_id = 'class-content' and (
    (storage.foldername(storage.objects.name))[1] = auth.uid()::text or exists (
      select 1
      from public.profiles p
      join public.class_contents c
        on c.id::text = (storage.foldername(storage.objects.name))[2]
        or c.id::text = (storage.foldername(storage.objects.name))[4]
      where p.id = auth.uid()
        and p.role = 'student'
        and c.class_grade = p.grade
        and c.class_section = p.section
        and not c.is_private
    ) or exists (
      select 1
      from public.class_content_files f
      join public.class_content_folders folder on folder.id = f.folder_id
      join public.profiles p
        on p.id = auth.uid()
       and p.role = 'student'
       and p.grade = folder.class_grade
       and p.section = folder.class_section
      where f.storage_path = storage.objects.name
    )
  )
);
create policy "class_content_storage_insert" on storage.objects for insert with check (
  bucket_id = 'class-content'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  )
);
create policy "class_content_storage_delete" on storage.objects for delete using (
  bucket_id = 'class-content'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
);
create policy "class_submission_storage_read" on storage.objects for select using (
  bucket_id = 'class-submissions' and (
    (storage.foldername(storage.objects.name))[1] = auth.uid()::text
    or exists (
      select 1
      from public.class_content_activity a
      join public.class_contents c on c.id = a.content_id
      where a.response_path = storage.objects.name and c.teacher_id = auth.uid()
    )
  )
);
create policy "class_submission_storage_insert" on storage.objects for insert with check (
  bucket_id = 'class-submissions'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
  and exists (
    select 1
    from public.profiles p
    join public.class_contents c
      on c.id::text = (storage.foldername(storage.objects.name))[2]
     and c.class_grade = p.grade
     and c.class_section = p.section
     and not c.is_private
    where p.id = auth.uid() and p.role = 'student'
  )
);
create policy "class_submission_storage_delete" on storage.objects for delete using (
  bucket_id = 'class-submissions'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'direct_messages'
  ) then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
end;
$$;

insert into public.profiles (
  id, email, first_name, last_name, role, grade, section
)
select
  id,
  'elbarto2113b@gmail.com',
  'El',
  'Barto',
  'student',
  '9th',
  'Thinkers — Biología'
from auth.users
where email = 'elbarto2113b@gmail.com'
on conflict (id) do update set
  email = excluded.email,
  first_name = excluded.first_name,
  last_name = excluded.last_name,
  role = excluded.role,
  grade = excluded.grade,
  section = excluded.section;

create or replace function public.create_direct_conversation(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  nueva_conversacion uuid;
  rol_actual public.app_role;
  rol_destinatario public.app_role;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if auth.uid() = other_user_id then
    raise exception 'No puedes crear una conversación contigo mismo';
  end if;

  select role into rol_actual from public.profiles where id = auth.uid();
  select role into rol_destinatario from public.profiles where id = other_user_id;
  if rol_actual is null or rol_destinatario is null then
    raise exception 'No se encontró uno de los participantes';
  end if;
  if rol_actual = 'student' and rol_destinatario <> 'teacher' then
    raise exception 'Los estudiantes solo pueden iniciar conversaciones con docentes';
  end if;

  select dc.id into nueva_conversacion
  from public.direct_conversations dc
  join public.direct_participants p1
    on p1.conversation_id = dc.id
  join public.direct_participants p2
    on p2.conversation_id = dc.id
  where p1.user_id = auth.uid()
    and p2.user_id = other_user_id
  limit 1;

  if nueva_conversacion is not null then
    return nueva_conversacion;
  end if;

  insert into public.direct_conversations default values
  returning id into nueva_conversacion;

  insert into public.direct_participants (conversation_id, user_id)
  values
    (nueva_conversacion, auth.uid()),
    (nueva_conversacion, other_user_id);

  return nueva_conversacion;
end;
$$;

create or replace function public.send_direct_message(
  target_conversation_id uuid,
  message_content text,
  attached_document_id uuid default null
)
returns public.direct_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  nuevo_mensaje public.direct_messages;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if not exists (
    select 1
    from public.direct_participants
    where conversation_id = target_conversation_id
      and user_id = auth.uid()
  ) then
    raise exception 'No eres participante de esta conversación';
  end if;

  if exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'student'
  ) and (
    not exists (
      select 1
      from public.direct_participants p
      join public.profiles teacher on teacher.id = p.user_id and teacher.role = 'teacher'
      where p.conversation_id = target_conversation_id
    )
    or exists (
      select 1
      from public.direct_participants p
      join public.profiles peer on peer.id = p.user_id
      where p.conversation_id = target_conversation_id
        and p.user_id <> auth.uid()
        and peer.role <> 'teacher'
    )
  ) then
    raise exception 'Los estudiantes solo pueden enviar mensajes a docentes';
  end if;

  insert into public.direct_messages (
    conversation_id,
    sender_id,
    content,
    document_id
  )
  values (
    target_conversation_id,
    auth.uid(),
    message_content,
    attached_document_id
  )
  returning * into nuevo_mensaje;

  return nuevo_mensaje;
end;
$$;

grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid) to authenticated;
create or replace function public.create_activity(
  course_name text,
  activity_title text,
  activity_instructions text,
  due_at timestamptz,
  priority text default 'importante'
)
returns public.assignments
language plpgsql
security definer
set search_path = public
as $$
declare
  course_id_found uuid;
  activity_created public.assignments;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher'
  ) then
    raise exception 'Solo los docentes pueden crear actividades';
  end if;

  select id into course_id_found
  from public.courses
  where teacher_id = auth.uid() and name = course_name
  limit 1;

  if course_id_found is null then
    insert into public.courses (name, teacher_id)
    values (course_name, auth.uid())
    returning id into course_id_found;
  end if;

  insert into public.assignments (
    course_id,
    teacher_id,
    title,
    instructions,
    due_at,
    published
  )
  values (
    course_id_found,
    auth.uid(),
    activity_title,
    activity_instructions,
    due_at,
    true
  )
  returning * into activity_created;

  return activity_created;
end;
$$;

grant execute on function public.create_activity(text, text, text, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
