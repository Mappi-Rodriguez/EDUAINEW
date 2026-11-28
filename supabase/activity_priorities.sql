-- Ejecutar después de schema.sql. Las actividades antiguas conservan prioridad desconocida.
begin;

alter table public.assignments add column if not exists priority text;
alter table public.assignments drop constraint if exists assignments_priority_check;
alter table public.assignments add constraint assignments_priority_check
  check (priority is null or priority in ('urgente', 'importante', 'baja'));

create or replace function public.create_activity(
  course_name text,
  activity_title text,
  activity_instructions text,
  due_at timestamptz,
  priority text default 'importante'
)
returns public.assignments
language plpgsql security definer set search_path = '' as $$
declare
  course_id_found uuid;
  activity_created public.assignments;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'teacher'
  ) then
    raise exception 'Solo los docentes pueden crear actividades' using errcode = '42501';
  end if;
  if priority is null or priority not in ('urgente', 'importante', 'baja') then
    raise exception 'Prioridad inválida' using errcode = '22023';
  end if;
  select id into course_id_found from public.courses
    where teacher_id = auth.uid() and name = course_name limit 1;
  if course_id_found is null then
    insert into public.courses (name, teacher_id)
      values (course_name, auth.uid()) returning id into course_id_found;
  end if;
  insert into public.assignments (course_id, teacher_id, title, instructions, due_at, published, priority)
    values (course_id_found, auth.uid(), activity_title, activity_instructions, due_at, true, priority)
    returning * into activity_created;
  return activity_created;
end;
$$;

revoke all on function public.create_activity(text, text, text, timestamptz, text) from public, anon;
grant execute on function public.create_activity(text, text, text, timestamptz, text) to authenticated;
notify pgrst, 'reload schema';
commit;
