-- Ejecutar después de workspace.sql y workspace_annotations.sql.
-- Las entregas anteriores a esta migración no reciben límites retroactivos.
begin;

create table if not exists public.workspace_submission_limits (
  content_id uuid not null,
  student_id uuid not null,
  first_submitted_at timestamptz not null,
  edit_rounds integer not null default 0 check (edit_rounds between 0 and 2),
  editing boolean not null default false,
  primary key (content_id, student_id),
  foreign key (content_id, student_id)
    references public.workspace_drafts(content_id, student_id) on delete cascade
);
alter table public.workspace_submission_limits enable row level security;
drop policy if exists workspace_submission_limits_read on public.workspace_submission_limits;
create policy workspace_submission_limits_read on public.workspace_submission_limits for select to authenticated
  using (exists (select 1 from public.workspace_drafts d
    where d.content_id = workspace_submission_limits.content_id and d.student_id = workspace_submission_limits.student_id));
revoke all on public.workspace_submission_limits from public, anon, authenticated;
grant select on public.workspace_submission_limits to authenticated;

create or replace function public.begin_workspace_edit(p_content_id uuid)
returns public.workspace_submission_limits
language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid := auth.uid();
  v_limit public.workspace_submission_limits%rowtype;
begin
  if v_student is null or not exists (
    select 1 from public.class_contents c join public.profiles p on p.id = v_student
      and p.role = 'student' and p.grade = c.class_grade and p.section = c.class_section
    where c.id = p_content_id and not c.is_private
  ) then raise exception 'No tienes permiso para editar esta actividad' using errcode = '42501'; end if;

  perform 1 from public.workspace_drafts d
    where d.content_id = p_content_id and d.student_id = v_student for update;
  select * into v_limit from public.workspace_submission_limits l
    where l.content_id = p_content_id and l.student_id = v_student for update;
  if not found then raise exception 'No hay una entrega nueva para editar' using errcode = '22023'; end if;
  if clock_timestamp() >= v_limit.first_submitted_at + interval '10 minutes' then
    raise exception 'Ya terminaron los 10 minutos para editar la entrega' using errcode = '42501';
  end if;
  if not v_limit.editing then
    if v_limit.edit_rounds >= 2 then
      raise exception 'Ya utilizaste las dos rondas de edición' using errcode = '42501';
    end if;
    update public.workspace_submission_limits l
      set edit_rounds = l.edit_rounds + 1, editing = true
      where l.content_id = p_content_id and l.student_id = v_student returning * into v_limit;
  end if;
  return v_limit;
end $$;
revoke all on function public.begin_workspace_edit(uuid) from public, anon, authenticated;
grant execute on function public.begin_workspace_edit(uuid) to authenticated;

create or replace function public.guard_workspace_draft_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_limit public.workspace_submission_limits%rowtype;
begin
  if new.answer_text is not distinct from old.answer_text and new.annotations is not distinct from old.annotations then
    return new;
  end if;
  select * into v_limit from public.workspace_submission_limits l
    where l.content_id = new.content_id and l.student_id = new.student_id for update;
  if found then
    if clock_timestamp() >= v_limit.first_submitted_at + interval '10 minutes' then
      raise exception 'Ya terminaron los 10 minutos para editar la entrega' using errcode = '42501';
    end if;
    if not v_limit.editing then
      raise exception 'Inicia una ronda de edición antes de cambiar el borrador' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_workspace_draft_edit() from public, anon, authenticated;
drop trigger if exists guard_workspace_draft_edit on public.workspace_drafts;
create trigger guard_workspace_draft_edit before update of answer_text, annotations on public.workspace_drafts
  for each row execute function public.guard_workspace_draft_edit();

create or replace function public.guard_workspace_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_limit public.workspace_submission_limits%rowtype;
begin
  if new.content_id is distinct from old.content_id or new.student_id is distinct from old.student_id then
    if exists (select 1 from public.workspace_submission_limits l
      where l.content_id = old.content_id and l.student_id = old.student_id) then
      raise exception 'No se puede cambiar el propietario de una entrega de Workspace' using errcode = '42501';
    end if;
  end if;
  if new.response_text is not distinct from old.response_text
    and new.response_path is not distinct from old.response_path
    and new.response_name is not distinct from old.response_name
    and new.responded_at is not distinct from old.responded_at then return new; end if;
  select * into v_limit from public.workspace_submission_limits l
    where l.content_id = old.content_id and l.student_id = old.student_id for update;
  if found then
    if clock_timestamp() >= v_limit.first_submitted_at + interval '10 minutes' then
      raise exception 'Ya terminaron los 10 minutos para actualizar la entrega' using errcode = '42501';
    end if;
    if not v_limit.editing then
      raise exception 'Inicia una ronda de edición antes de actualizar la entrega' using errcode = '42501';
    end if;
    if new.response_path is null
      or not starts_with(new.response_path, old.student_id::text || '/' || old.content_id::text || '/workspace/')
      or new.response_path !~ '\.pdf$'
      or not exists (select 1 from storage.objects o where o.bucket_id = 'class-submissions' and o.name = new.response_path)
      or new.responded_at is null then
      raise exception 'La entrega del Workspace no es válida' using errcode = '22023';
    end if;
    update public.workspace_submission_limits l set editing = false
      where l.content_id = old.content_id and l.student_id = old.student_id;
  end if;
  return new;
end $$;
revoke all on function public.guard_workspace_submission() from public, anon, authenticated;
drop trigger if exists guard_workspace_submission on public.class_content_activity;
create trigger guard_workspace_submission before update on public.class_content_activity
  for each row execute function public.guard_workspace_submission();

create or replace function public.record_first_workspace_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.responded_at is not null and new.response_path is not null
    and starts_with(new.response_path, new.student_id::text || '/' || new.content_id::text || '/workspace/')
    and (tg_op = 'INSERT' or old.responded_at is null) then
    insert into public.workspace_submission_limits(content_id, student_id, first_submitted_at)
      values (new.content_id, new.student_id, clock_timestamp())
      on conflict (content_id, student_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.record_first_workspace_submission() from public, anon, authenticated;
drop trigger if exists record_first_workspace_submission on public.class_content_activity;
create trigger record_first_workspace_submission after insert or update on public.class_content_activity
  for each row execute function public.record_first_workspace_submission();

notify pgrst, 'reload schema';
commit;
