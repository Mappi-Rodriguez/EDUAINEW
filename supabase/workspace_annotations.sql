-- Respuestas sobre fichas PDF. Ejecutar después de workspace.sql.
begin;

alter table public.workspace_drafts add column if not exists annotations jsonb not null default '[]'::jsonb;
alter table public.workspace_versions add column if not exists annotations jsonb not null default '[]'::jsonb;

create or replace function public.workspace_version_annotations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select d.annotations into new.annotations from public.workspace_drafts d
    where d.content_id = new.content_id and d.student_id = new.student_id;
  return new;
end $$;
revoke all on function public.workspace_version_annotations() from public, anon, authenticated;
drop trigger if exists workspace_version_annotations on public.workspace_versions;
create trigger workspace_version_annotations before insert on public.workspace_versions
  for each row execute function public.workspace_version_annotations();

create or replace function public.save_workspace_draft_annotated(
  p_content_id uuid, p_answer_text text, p_annotations jsonb, p_expected_revision integer
) returns table (revision integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid := auth.uid();
  v_current public.workspace_drafts%rowtype;
  v_attachments jsonb;
  v_note jsonb;
  v_revision integer;
  v_updated timestamptz;
begin
  select c.attachments into v_attachments from public.class_contents c
    join public.profiles p on p.id = v_student and p.role = 'student'
      and p.grade = c.class_grade and p.section = c.class_section
    where c.id = p_content_id and not c.is_private;
  if v_student is null or not found then
    raise exception 'No tienes permiso para guardar este borrador' using errcode = '42501';
  end if;
  if p_answer_text is null or char_length(p_answer_text) > 50000
    or p_expected_revision is null or p_expected_revision < 0
    or p_annotations is null or jsonb_typeof(p_annotations) <> 'array' then
    raise exception 'Contenido o revisión inválidos' using errcode = '22023';
  end if;
  if jsonb_array_length(p_annotations) > 100 or octet_length(p_annotations::text) > 80000 then
    raise exception 'Demasiadas respuestas sobre el PDF' using errcode = '22023';
  end if;
  for v_note in select value from jsonb_array_elements(p_annotations) loop
    if jsonb_typeof(v_note) <> 'object'
      or jsonb_typeof(v_note->'id') is distinct from 'string'
      or jsonb_typeof(v_note->'file') is distinct from 'string'
      or jsonb_typeof(v_note->'page') is distinct from 'number'
      or jsonb_typeof(v_note->'x') is distinct from 'number'
      or jsonb_typeof(v_note->'y') is distinct from 'number'
      or jsonb_typeof(v_note->'text') is distinct from 'string'
      or length(v_note->>'id') not between 1 and 80
      or length(v_note->>'text') > 180 then
      raise exception 'Respuesta sobre el PDF inválida' using errcode = '22023';
    end if;
    if (v_note->>'page') !~ '^[1-9][0-9]{0,3}$'
      or (v_note->>'x')::numeric not between 0 and 1
      or (v_note->>'y')::numeric not between 0 and 1
      or not exists (
        select 1 from jsonb_array_elements(v_attachments) a
        where a->>'ruta' = v_note->>'file'
          and (a->>'tipo' = 'application/pdf' or lower(a->>'nombre') like '%.pdf')
      ) then
      raise exception 'La respuesta no corresponde a una ficha PDF válida' using errcode = '22023';
    end if;
  end loop;
  if (select count(distinct value->>'id') from jsonb_array_elements(p_annotations)) <> jsonb_array_length(p_annotations) then
    raise exception 'Hay respuestas duplicadas' using errcode = '22023';
  end if;
  insert into public.workspace_drafts(content_id, student_id) values(p_content_id, v_student)
    on conflict (content_id, student_id) do nothing;
  select * into v_current from public.workspace_drafts d
    where d.content_id = p_content_id and d.student_id = v_student for update;
  if v_current.answer_text = p_answer_text and v_current.annotations = p_annotations then
    return query select v_current.revision, v_current.updated_at;
    return;
  end if;
  if v_current.revision <> p_expected_revision then
    raise exception 'El borrador cambió en otra sesión' using errcode = '40001';
  end if;
  update public.workspace_drafts d set answer_text = p_answer_text, annotations = p_annotations,
    revision = d.revision + 1, updated_at = clock_timestamp()
    where d.content_id = p_content_id and d.student_id = v_student
    returning d.revision, d.updated_at into v_revision, v_updated;
  insert into public.workspace_versions(content_id, student_id, revision, answer_text, created_at)
    values(p_content_id, v_student, v_revision, p_answer_text, v_updated);
  return query select v_revision, v_updated;
end $$;
revoke all on function public.save_workspace_draft_annotated(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_workspace_draft_annotated(uuid, text, jsonb, integer) to authenticated;

create table if not exists public.workspace_submission_revisions (
  content_id uuid not null,
  student_id uuid not null,
  submission_path text not null,
  revision integer not null,
  primary key (content_id, student_id),
  foreign key (content_id, student_id) references public.workspace_drafts(content_id, student_id) on delete cascade
);
alter table public.workspace_submission_revisions enable row level security;
drop policy if exists workspace_submission_revisions_read on public.workspace_submission_revisions;
create policy workspace_submission_revisions_read on public.workspace_submission_revisions for select to authenticated
  using (exists (select 1 from public.workspace_drafts d
    where d.content_id = workspace_submission_revisions.content_id and d.student_id = workspace_submission_revisions.student_id));
revoke all on public.workspace_submission_revisions from public, anon, authenticated;
grant select on public.workspace_submission_revisions to authenticated;

create or replace function public.submit_workspace_annotated(
  p_content_id uuid, p_expected_revision integer, p_pdf_path text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid := auth.uid();
  v_draft public.workspace_drafts%rowtype;
  v_text text;
  v_submitted timestamptz;
  v_existing_path text;
begin
  if v_student is null or not exists (
    select 1 from public.class_contents c join public.profiles p on p.id = v_student
      and p.role = 'student' and p.grade = c.class_grade and p.section = c.class_section
    where c.id = p_content_id and not c.is_private
  ) then raise exception 'No tienes permiso para entregar esta actividad' using errcode = '42501'; end if;
  if p_pdf_path is null or not starts_with(p_pdf_path, v_student::text || '/' || p_content_id::text || '/workspace/')
    or p_pdf_path !~ '\.pdf$' or not exists (
      select 1 from storage.objects o where o.bucket_id = 'class-submissions' and o.name = p_pdf_path
    ) then raise exception 'El PDF de la entrega no está disponible' using errcode = '22023'; end if;
  select * into v_draft from public.workspace_drafts d
    where d.content_id = p_content_id and d.student_id = v_student for update;
  if not found or p_expected_revision is distinct from v_draft.revision then
    raise exception 'Guarda el borrador actualizado antes de entregarlo' using errcode = '40001';
  end if;
  select concat_ws(E'\n\n', nullif(btrim(v_draft.answer_text), ''),
    nullif(string_agg(nullif(btrim(a.value->>'text'), ''), E'\n' order by a.ordinality), ''))
    into v_text from jsonb_array_elements(v_draft.annotations) with ordinality a(value, ordinality);
  if nullif(btrim(v_text), '') is null then
    raise exception 'Escribe al menos una respuesta antes de entregar' using errcode = '22023';
  end if;
  select a.response_path, a.responded_at into v_existing_path, v_submitted
    from public.class_content_activity a where a.content_id = p_content_id and a.student_id = v_student;
  if v_existing_path = p_pdf_path then return v_submitted; end if;
  v_submitted := clock_timestamp();
  insert into public.class_content_activity(content_id, student_id, read_at, response_text, response_path, response_name, responded_at)
    values(p_content_id, v_student, v_submitted, v_text, p_pdf_path, 'workspace.pdf', v_submitted)
  on conflict (content_id, student_id) do update
    set read_at = coalesce(class_content_activity.read_at, excluded.read_at), response_text = excluded.response_text,
      response_path = excluded.response_path, response_name = excluded.response_name, responded_at = excluded.responded_at;
  insert into public.workspace_submission_revisions(content_id, student_id, submission_path, revision)
    values(p_content_id, v_student, p_pdf_path, v_draft.revision)
  on conflict (content_id, student_id) do update
    set submission_path = excluded.submission_path, revision = excluded.revision;
  return v_submitted;
end $$;
revoke all on function public.submit_workspace_annotated(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.submit_workspace_annotated(uuid, integer, text) to authenticated;

create or replace function public.submit_workspace(
  p_content_id uuid, p_expected_revision integer, p_pdf_path text
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_annotations jsonb;
begin
  select d.annotations into v_annotations from public.workspace_drafts d
    where d.content_id = p_content_id and d.student_id = auth.uid() for update;
  if v_annotations is not null and v_annotations <> '[]'::jsonb then
    raise exception 'Actualiza EDUAI antes de entregar las respuestas del PDF' using errcode = '22023';
  end if;
  return public.submit_workspace_annotated(p_content_id, p_expected_revision, p_pdf_path);
end $$;
revoke all on function public.submit_workspace(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.submit_workspace(uuid, integer, text) to authenticated;
notify pgrst, 'reload schema';
commit;
