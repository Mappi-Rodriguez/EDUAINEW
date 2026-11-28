create table if not exists public.student_family_contacts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  family_name text not null,
  contact_name text not null,
  relationship text not null,
  phone text not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint student_family_contacts_teacher_student_key unique (id, teacher_id, student_id)
);

create index if not exists student_family_contacts_lookup_idx
  on public.student_family_contacts (teacher_id, student_id, family_name);

create table if not exists public.family_appointments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  family_contact_id uuid not null,
  scheduled_at timestamptz not null,
  meeting_type text not null check (meeting_type in ('in_person', 'phone', 'video_call')),
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint family_appointments_contact_owner_fk
    foreign key (family_contact_id, teacher_id, student_id)
    references public.student_family_contacts (id, teacher_id, student_id)
    on delete cascade
);

create index if not exists family_appointments_teacher_schedule_idx
  on public.family_appointments (teacher_id, scheduled_at);

alter table public.student_family_contacts enable row level security;
alter table public.family_appointments enable row level security;

drop policy if exists "student_family_contacts_teacher_access" on public.student_family_contacts;
create policy "student_family_contacts_teacher_access" on public.student_family_contacts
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
    where student.id = student_id and student.role = 'student'
  )
);

drop policy if exists "family_appointments_teacher_access" on public.family_appointments;
create policy "family_appointments_teacher_access" on public.family_appointments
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
);

grant select, insert, update, delete on public.student_family_contacts to authenticated;
grant select, insert, update, delete on public.family_appointments to authenticated;
