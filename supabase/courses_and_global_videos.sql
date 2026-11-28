begin;

alter table public.courses add column if not exists class_grade text;
alter table public.courses add column if not exists class_section text;
create unique index if not exists courses_class_owner_key
  on public.courses (id, teacher_id, class_grade, class_section);

alter table public.class_contents add column if not exists course_id uuid;
alter table public.class_content_folders add column if not exists course_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'class_contents_course_owner_fk' and conrelid = 'public.class_contents'::regclass) then
    alter table public.class_contents add constraint class_contents_course_owner_fk
      foreign key (course_id, teacher_id, class_grade, class_section)
      references public.courses (id, teacher_id, class_grade, class_section);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'class_folders_course_owner_fk' and conrelid = 'public.class_content_folders'::regclass) then
    alter table public.class_content_folders add constraint class_folders_course_owner_fk
      foreign key (course_id, teacher_id, class_grade, class_section)
      references public.courses (id, teacher_id, class_grade, class_section);
  end if;
end $$;

drop policy if exists courses_class_read on public.courses;
create policy courses_class_read on public.courses for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student'
    and p.grade = class_grade and p.section = class_section)
);
grant select on public.courses to authenticated;

create or replace function public.create_class_course(
  p_name text, p_description text, p_grade text, p_section text
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_course uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher') then
    raise exception 'Solo los docentes pueden crear cursos';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100
    or p_grade is null or char_length(btrim(p_grade)) not between 1 and 100
    or p_section is null or char_length(btrim(p_section)) not between 1 and 150
    or p_description is null or char_length(p_description) > 2000 then
    raise exception 'Datos del curso inválidos';
  end if;
  insert into public.courses (name, description, teacher_id, class_grade, class_section)
    values (btrim(p_name), btrim(p_description), auth.uid(), p_grade, p_section)
    returning id into new_course;
  return new_course;
end $$;
revoke all on function public.create_class_course(text,text,text,text) from public, anon;
grant execute on function public.create_class_course(text,text,text,text) to authenticated;

alter table public.youtube_class_videos add column if not exists audience text not null default 'class';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'youtube_video_audience_check' and conrelid = 'public.youtube_class_videos'::regclass) then
    alter table public.youtube_class_videos add constraint youtube_video_audience_check check (audience in ('class','all'));
  end if;
end $$;
drop policy if exists youtube_global_student_read on public.youtube_class_videos;
create policy youtube_global_student_read on public.youtube_class_videos for select to authenticated using (
  audience = 'all' and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student')
);
notify pgrst, 'reload schema';
commit;
