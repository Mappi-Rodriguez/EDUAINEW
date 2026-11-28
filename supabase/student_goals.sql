create table if not exists public.student_goals (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  description text check (description is null or length(description) <= 500),
  target_date date,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists student_goals_student_idx
  on public.student_goals (student_id, completed, target_date);

alter table public.student_goals enable row level security;

drop policy if exists "student_goals_owner_access" on public.student_goals;
create policy "student_goals_owner_access" on public.student_goals
for all using (
  student_id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'student'
  )
)
with check (
  student_id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'student'
  )
);

grant select, insert, update, delete on public.student_goals to authenticated;

notify pgrst, 'reload schema';
