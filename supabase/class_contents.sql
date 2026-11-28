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

create table if not exists public.youtube_class_videos (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  title text not null check (length(btrim(title)) between 1 and 150),
  youtube_id text not null,
  is_playlist boolean not null default false,
  created_at timestamptz not null default now(),
  check (
    (is_playlist and youtube_id ~ '^[A-Za-z0-9_-]+$')
    or (not is_playlist and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
  )
);

create index if not exists youtube_class_videos_course_idx
  on public.youtube_class_videos (class_grade, class_section, created_at desc);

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

create table if not exists public.class_content_reflections (
  content_id uuid not null references public.class_contents(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  comprehension text not null check (comprehension in ('very_well', 'most', 'some_doubts', 'reexplain')),
  used_ai boolean not null,
  ai_purposes text[] not null default array[]::text[],
  learning_takeaway text not null check (length(btrim(learning_takeaway)) between 1 and 2000),
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'difficult')),
  reinforcement_topic text not null check (reinforcement_topic in ('none', 'understand', 'practice', 'teacher_explanation')),
  submitted_at timestamptz not null default now(),
  primary key (content_id, student_id),
  check (
    (used_ai and cardinality(ai_purposes) > 0)
    or (not used_ai and cardinality(ai_purposes) = 0)
  ),
  check (
    ai_purposes <@ array['understand', 'research', 'organize', 'correct', 'generate']::text[]
  )
);

create index if not exists class_content_activity_student_idx
  on public.class_content_activity (student_id, content_id);
create index if not exists class_content_reflections_student_idx
  on public.class_content_reflections (student_id, content_id);

alter table public.class_contents enable row level security;
alter table public.class_content_activity enable row level security;
alter table public.class_content_reflections enable row level security;
alter table public.class_content_folders enable row level security;
alter table public.class_content_files enable row level security;
alter table public.youtube_class_videos enable row level security;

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
drop policy if exists "class_content_reflections_read" on public.class_content_reflections;
drop policy if exists "class_content_reflections_student_insert" on public.class_content_reflections;
drop policy if exists "class_content_reflections_student_update" on public.class_content_reflections;
drop policy if exists "youtube_class_videos_read" on public.youtube_class_videos;
drop policy if exists "youtube_class_videos_teacher_insert" on public.youtube_class_videos;
drop policy if exists "youtube_class_videos_teacher_update" on public.youtube_class_videos;
drop policy if exists "youtube_class_videos_teacher_delete" on public.youtube_class_videos;

create policy "class_content_folders_read" on public.class_content_folders
for select using (
  auth.uid() = teacher_id or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'student'
      and p.grade = class_grade
      and p.section = class_section
  )
);

create policy "class_content_folders_teacher_insert" on public.class_content_folders
for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  )
);

create policy "class_content_folders_teacher_update" on public.class_content_folders
for update using (auth.uid() = teacher_id)
with check (auth.uid() = teacher_id);

create policy "class_content_folders_teacher_delete" on public.class_content_folders
for delete using (auth.uid() = teacher_id);

grant select, insert, update, delete on public.class_content_folders to authenticated;

create policy "class_content_files_read" on public.class_content_files
for select using (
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

create policy "class_content_files_teacher_insert" on public.class_content_files
for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.class_content_folders f
    join public.profiles p on p.id = auth.uid() and p.role = 'teacher'
    where f.id = folder_id and f.teacher_id = auth.uid()
  )
);

create policy "class_content_files_teacher_delete" on public.class_content_files
for delete using (auth.uid() = teacher_id);

grant select, insert, delete on public.class_content_files to authenticated;

create policy "class_contents_read" on public.class_contents
for select using (
  auth.uid() = teacher_id or (
    not is_private and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'student'
        and p.grade = class_grade
        and p.section = class_section
    )
  )
);

create policy "class_contents_teacher_insert" on public.class_contents
for insert with check (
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

create policy "class_contents_teacher_update" on public.class_contents
for update using (auth.uid() = teacher_id)
with check (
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

create policy "class_contents_teacher_delete" on public.class_contents
for delete using (auth.uid() = teacher_id);

grant select, insert, update, delete on public.class_contents to authenticated;

create policy "youtube_class_videos_read" on public.youtube_class_videos
for select using (
  auth.uid() = teacher_id or exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'student'
      and p.grade = youtube_class_videos.class_grade
      and p.section = youtube_class_videos.class_section
  )
);

create policy "youtube_class_videos_teacher_insert" on public.youtube_class_videos
for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  )
);

create policy "youtube_class_videos_teacher_update" on public.youtube_class_videos
for update to authenticated using (
  teacher_id = auth.uid() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  )
) with check (
  teacher_id = auth.uid() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  )
);

create policy "youtube_class_videos_teacher_delete" on public.youtube_class_videos
for delete to authenticated using (
  teacher_id = auth.uid() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  )
);

grant select, insert, update, delete on public.youtube_class_videos to authenticated;

create policy "class_content_activity_read" on public.class_content_activity
for select using (
  student_id = auth.uid() or exists (
    select 1 from public.class_contents c
    where c.id = content_id and c.teacher_id = auth.uid()
  )
);

create policy "class_content_activity_student_insert" on public.class_content_activity
for insert with check (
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

create policy "class_content_activity_student_update" on public.class_content_activity
for update using (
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
)
with check (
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

create policy "class_content_reflections_read" on public.class_content_reflections
for select using (
  student_id = auth.uid() or exists (
    select 1 from public.class_contents c
    where c.id = content_id and c.teacher_id = auth.uid()
  )
);

create policy "class_content_reflections_student_insert" on public.class_content_reflections
for insert with check (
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

create policy "class_content_reflections_student_update" on public.class_content_reflections
for update using (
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
)
with check (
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

grant select, insert, update on public.class_content_reflections to authenticated;

insert into storage.buckets (id, name, public)
values ('class-content', 'class-content', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('class-submissions', 'class-submissions', false)
on conflict (id) do update set public = false;

drop policy if exists "class_content_storage_read" on storage.objects;
drop policy if exists "class_content_storage_insert" on storage.objects;
drop policy if exists "class_content_storage_delete" on storage.objects;
drop policy if exists "class_submission_storage_read" on storage.objects;
drop policy if exists "class_submission_storage_insert" on storage.objects;
drop policy if exists "class_submission_storage_delete" on storage.objects;

create policy "class_content_storage_read" on storage.objects
for select using (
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

create policy "class_content_storage_insert" on storage.objects
for insert with check (
  bucket_id = 'class-content'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  )
);

create policy "class_content_storage_delete" on storage.objects
for delete using (
  bucket_id = 'class-content'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
);

create policy "class_submission_storage_read" on storage.objects
for select using (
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

create policy "class_submission_storage_insert" on storage.objects
for insert with check (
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

create policy "class_submission_storage_delete" on storage.objects
for delete using (
  bucket_id = 'class-submissions'
  and (storage.foldername(storage.objects.name))[1] = auth.uid()::text
);

notify pgrst, 'reload schema';
