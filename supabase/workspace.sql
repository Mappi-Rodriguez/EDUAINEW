-- Primera etapa de Workspace: borradores e historial de versiones.
-- Requiere public.profiles y public.class_contents de class_contents.sql.
create table if not exists public.workspace_drafts (
  content_id uuid not null references public.class_contents(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  answer_text text not null default '' check (char_length(answer_text) <= 50000),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  primary key (content_id, student_id)
);

create table if not exists public.workspace_versions (
  content_id uuid not null,
  student_id uuid not null,
  revision integer not null check (revision > 0),
  answer_text text not null check (char_length(answer_text) <= 50000),
  created_at timestamptz not null default now(),
  primary key (content_id, student_id, revision),
  foreign key (content_id, student_id)
    references public.workspace_drafts(content_id, student_id) on delete cascade
);

alter table public.workspace_drafts enable row level security;
alter table public.workspace_versions enable row level security;

drop policy if exists workspace_drafts_read on public.workspace_drafts;
create policy workspace_drafts_read on public.workspace_drafts for select to authenticated
using (
  exists (
    select 1 from public.class_contents c
    where c.id = content_id and (
      c.teacher_id = auth.uid()
      or (
        student_id = auth.uid() and not c.is_private
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'student'
            and p.grade = c.class_grade and p.section = c.class_section
        )
      )
    )
  )
);

drop policy if exists workspace_versions_read on public.workspace_versions;
create policy workspace_versions_read on public.workspace_versions for select to authenticated
using (
  exists (
    select 1 from public.workspace_drafts d
    where d.content_id = workspace_versions.content_id
      and d.student_id = workspace_versions.student_id
  )
);

revoke all on public.workspace_drafts from public, anon, authenticated;
revoke all on public.workspace_versions from public, anon, authenticated;
grant select on public.workspace_drafts, public.workspace_versions to authenticated;

create or replace function public.save_workspace_draft(
  p_content_id uuid,
  p_answer_text text,
  p_expected_revision integer
) returns table (revision integer, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_current_revision integer;
  v_current_text text;
  v_updated_at timestamptz;
begin
  if v_student_id is null or not exists (
    select 1 from public.class_contents c
    join public.profiles p on p.id = v_student_id
      and p.role = 'student'
      and p.grade = c.class_grade
      and p.section = c.class_section
    where c.id = p_content_id and not c.is_private
  ) then
    raise exception 'No tienes permiso para guardar este borrador' using errcode = '42501';
  end if;

  if p_answer_text is null or char_length(p_answer_text) > 50000
    or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Contenido o revisión inválidos' using errcode = '22023';
  end if;

  insert into public.workspace_drafts (content_id, student_id)
  values (p_content_id, v_student_id)
  on conflict (content_id, student_id) do nothing;

  select d.revision, d.answer_text into v_current_revision, v_current_text
  from public.workspace_drafts d
  where d.content_id = p_content_id and d.student_id = v_student_id
  for update;

  if v_current_text = p_answer_text then
    select d.updated_at into v_updated_at from public.workspace_drafts d
    where d.content_id = p_content_id and d.student_id = v_student_id;
    return query select v_current_revision, v_updated_at;
    return;
  end if;

  if v_current_revision <> p_expected_revision then
    raise exception 'El borrador cambió en otra sesión' using errcode = '40001';
  end if;

  update public.workspace_drafts d
  set answer_text = p_answer_text, revision = d.revision + 1, updated_at = clock_timestamp()
  where d.content_id = p_content_id and d.student_id = v_student_id
  returning d.revision, d.updated_at into v_current_revision, v_updated_at;

  insert into public.workspace_versions (content_id, student_id, revision, answer_text, created_at)
  values (p_content_id, v_student_id, v_current_revision, p_answer_text, v_updated_at);

  return query select v_current_revision, v_updated_at;
end;
$$;

revoke all on function public.save_workspace_draft(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.save_workspace_draft(uuid, text, integer) to authenticated;

create or replace function public.submit_workspace(
  p_content_id uuid,
  p_expected_revision integer,
  p_pdf_path text
) returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_revision integer;
  v_answer text;
  v_submitted_at timestamptz;
  v_existing_path text;
begin
  if v_student_id is null or not exists (
    select 1 from public.class_contents c
    join public.profiles p on p.id = v_student_id
      and p.role = 'student'
      and p.grade = c.class_grade
      and p.section = c.class_section
    where c.id = p_content_id and not c.is_private
  ) then
    raise exception 'No tienes permiso para entregar esta actividad' using errcode = '42501';
  end if;

  if p_pdf_path is null
    or not starts_with(p_pdf_path, v_student_id::text || '/' || p_content_id::text || '/workspace/')
    or p_pdf_path !~ '\.pdf$'
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'class-submissions' and o.name = p_pdf_path
    ) then
    raise exception 'El PDF de la entrega no está disponible' using errcode = '22023';
  end if;

  select d.revision, d.answer_text into v_revision, v_answer
  from public.workspace_drafts d
  where d.content_id = p_content_id and d.student_id = v_student_id
  for update;
  if not found or p_expected_revision is distinct from v_revision or nullif(btrim(v_answer), '') is null then
    raise exception 'Guarda el borrador actualizado antes de entregarlo' using errcode = '40001';
  end if;

  select a.response_path, a.responded_at into v_existing_path, v_submitted_at
  from public.class_content_activity a
  where a.content_id = p_content_id and a.student_id = v_student_id;
  if v_existing_path = p_pdf_path then
    return v_submitted_at;
  end if;

  v_submitted_at := clock_timestamp();
  insert into public.class_content_activity (
    content_id, student_id, read_at, response_text, response_path, response_name, responded_at
  ) values (
    p_content_id, v_student_id, v_submitted_at, v_answer, p_pdf_path, 'workspace.pdf', v_submitted_at
  )
  on conflict (content_id, student_id) do update
  set read_at = coalesce(class_content_activity.read_at, excluded.read_at),
      response_text = excluded.response_text,
      response_path = excluded.response_path,
      response_name = excluded.response_name,
      responded_at = excluded.responded_at;
  return v_submitted_at;
end;
$$;

revoke all on function public.submit_workspace(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.submit_workspace(uuid, integer, text) to authenticated;

create table if not exists public.workspace_reviews (
  content_id uuid not null references public.class_contents(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  submission_path text not null,
  score smallint not null check (score between 0 and 20),
  feedback text not null default '' check (char_length(feedback) <= 2000),
  reviewed_at timestamptz not null default now(),
  primary key (content_id, student_id)
);

alter table public.workspace_reviews enable row level security;
drop policy if exists workspace_reviews_read on public.workspace_reviews;
create policy workspace_reviews_read on public.workspace_reviews for select to authenticated
using (
  exists (
    select 1 from public.class_contents c
    where c.id = content_id and (
      c.teacher_id = auth.uid()
      or (
        student_id = auth.uid() and not c.is_private
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.role = 'student'
            and p.grade = c.class_grade and p.section = c.class_section
        )
      )
    )
  )
);
revoke all on public.workspace_reviews from public, anon, authenticated;
grant select on public.workspace_reviews to authenticated;

create or replace function public.review_workspace(
  p_content_id uuid,
  p_student_id uuid,
  p_submission_path text,
  p_score integer,
  p_feedback text
) returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
  v_reviewed_at timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.class_contents c
    join public.profiles p on p.id = auth.uid() and p.role = 'teacher'
    where c.id = p_content_id and c.teacher_id = auth.uid()
  ) then
    raise exception 'No tienes permiso para calificar esta actividad' using errcode = '42501';
  end if;
  if p_score is null or p_score < 0 or p_score > 20
    or p_feedback is null or char_length(p_feedback) > 2000 then
    raise exception 'Calificación u observación inválidas' using errcode = '22023';
  end if;

  select a.response_path into v_path
  from public.class_content_activity a
  where a.content_id = p_content_id and a.student_id = p_student_id and a.responded_at is not null
  for update;
  if v_path is null or v_path is distinct from p_submission_path
    or not starts_with(v_path, p_student_id::text || '/' || p_content_id::text || '/workspace/') then
    raise exception 'La entrega cambió o no está disponible' using errcode = '40001';
  end if;

  v_reviewed_at := clock_timestamp();
  insert into public.workspace_reviews (content_id, student_id, submission_path, score, feedback, reviewed_at)
  values (p_content_id, p_student_id, v_path, p_score, p_feedback, v_reviewed_at)
  on conflict (content_id, student_id) do update
  set submission_path = excluded.submission_path,
      score = excluded.score,
      feedback = excluded.feedback,
      reviewed_at = excluded.reviewed_at;
  return v_reviewed_at;
end;
$$;

revoke all on function public.review_workspace(uuid, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.review_workspace(uuid, uuid, text, integer, text) to authenticated;
