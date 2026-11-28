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

alter table public.student_gradebooks enable row level security;
alter table public.gradebook_activities enable row level security;
alter table public.student_activity_grades enable row level security;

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

notify pgrst, 'reload schema';
