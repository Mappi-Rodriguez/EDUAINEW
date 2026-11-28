create table if not exists public.class_attendance (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  attendance_date date not null,
  status text not null check (status in ('present', 'late', 'absent')),
  created_at timestamptz not null default now(),
  constraint class_attendance_daily_student_key
    unique (teacher_id, class_grade, class_section, student_id, attendance_date)
);

create index if not exists class_attendance_class_date_idx
  on public.class_attendance (teacher_id, class_grade, class_section, attendance_date);

alter table public.class_attendance enable row level security;

drop policy if exists "class_attendance_teacher_access" on public.class_attendance;
create policy "class_attendance_teacher_access" on public.class_attendance
for all using (
  teacher_id = auth.uid()
  and exists (
    select 1 from public.profiles teacher
    where teacher.id = auth.uid() and teacher.role = 'teacher'
  )
)
with check (
  teacher_id = auth.uid()
  and exists (
    select 1 from public.profiles teacher
    where teacher.id = auth.uid() and teacher.role = 'teacher'
  )
  and exists (
    select 1 from public.profiles student
    where student.id = student_id
      and student.role = 'student'
      and student.grade = class_grade
      and student.section = class_section
  )
);

grant select, insert, update, delete on public.class_attendance to authenticated;

create or replace function public.get_class_attendance_days(
  target_grade text,
  target_section text
)
returns table (
  attendance_date date,
  present_count bigint,
  late_count bigint,
  absent_count bigint,
  total_count bigint
)
language sql
stable
as $$
  select
    attendance.attendance_date,
    count(*) filter (where attendance.status = 'present'),
    count(*) filter (where attendance.status = 'late'),
    count(*) filter (where attendance.status = 'absent'),
    count(*)
  from public.class_attendance attendance
  where attendance.teacher_id = auth.uid()
    and attendance.class_grade = target_grade
    and attendance.class_section = target_section
  group by attendance.attendance_date
  order by attendance.attendance_date desc;
$$;

grant execute on function public.get_class_attendance_days(text, text) to authenticated;

notify pgrst, 'reload schema';
