create table if not exists public.student_birthdays (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date not null,
  updated_at timestamptz not null default now()
);

alter table public.student_birthdays enable row level security;

drop policy if exists "student_birthdays_class_read" on public.student_birthdays;
drop policy if exists "student_birthdays_owner_manage" on public.student_birthdays;

create policy "student_birthdays_class_read" on public.student_birthdays
for select using (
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

create policy "student_birthdays_owner_manage" on public.student_birthdays
for all using (
  student_id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'student'
  )
)
with check (
  student_id = auth.uid()
  and birth_date <= current_date
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'student'
  )
);

grant select, insert, update, delete on public.student_birthdays to authenticated;

notify pgrst, 'reload schema';
