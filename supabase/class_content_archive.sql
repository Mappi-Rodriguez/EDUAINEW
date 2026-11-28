-- Archivar actividades sin eliminar entregas, borradores ni archivos.
-- Ejecutar después de class_contents.sql.
begin;

alter table public.class_contents
  add column if not exists archived_at timestamptz,
  add column if not exists archived_was_private boolean;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.class_contents'::regclass
    and conname = 'class_contents_archive_state_valid') then
    alter table public.class_contents add constraint class_contents_archive_state_valid check (
      (archived_at is null and archived_was_private is null)
      or (archived_at is not null and archived_was_private is not null and is_private)
    );
  end if;
end $$;

create or replace function public.set_class_content_archived(p_content_id uuid, p_archived boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_content public.class_contents%rowtype;
begin
  if auth.uid() is null or p_archived is null or not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'
  ) then raise exception 'No tienes permiso para modificar esta actividad' using errcode = '42501'; end if;
  select * into v_content from public.class_contents c
    where c.id = p_content_id and c.teacher_id = auth.uid() for update;
  if not found then raise exception 'No tienes permiso para modificar esta actividad' using errcode = '42501'; end if;
  if p_archived and v_content.archived_at is null then
    update public.class_contents set archived_at = clock_timestamp(), archived_was_private = v_content.is_private,
      is_private = true where id = p_content_id;
  elsif not p_archived and v_content.archived_at is not null then
    update public.class_contents set archived_at = null, is_private = v_content.archived_was_private,
      archived_was_private = null where id = p_content_id;
  end if;
  return true;
end $$;
revoke all on function public.set_class_content_archived(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_class_content_archived(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
