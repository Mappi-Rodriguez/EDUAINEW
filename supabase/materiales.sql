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

alter table public.class_lesson_materials enable row level security;

drop policy if exists "lesson_materials_read_class" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_insert" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_update" on public.class_lesson_materials;
drop policy if exists "lesson_materials_teacher_delete" on public.class_lesson_materials;

create policy "lesson_materials_read_class" on public.class_lesson_materials
for select using (
  auth.uid() = teacher_id or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'student'
      and p.grade = class_grade
      and p.section = class_section
  )
);

create policy "lesson_materials_teacher_insert" on public.class_lesson_materials
for insert with check (
  auth.uid() = teacher_id and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'teacher'
  )
);

create policy "lesson_materials_teacher_update" on public.class_lesson_materials
for update using (auth.uid() = teacher_id)
with check (auth.uid() = teacher_id);

create policy "lesson_materials_teacher_delete" on public.class_lesson_materials
for delete using (auth.uid() = teacher_id);

grant select, insert, update, delete on public.class_lesson_materials to authenticated;
notify pgrst, 'reload schema';