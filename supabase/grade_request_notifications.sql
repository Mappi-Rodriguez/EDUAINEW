-- Ejecutar después de student_groups_grade_requests.sql y gradebook.sql.
begin;

alter table public.grade_requests
  add column if not exists activity_id uuid references public.gradebook_activities(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists student_seen_at timestamptz;

create table if not exists public.grade_request_activities (
  source text not null check (source in ('assignment', 'content')),
  origin_id uuid not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  grade text not null,
  activity_id uuid not null unique references public.gradebook_activities(id) on delete cascade,
  primary key (source, origin_id, teacher_id, grade)
);
alter table public.grade_request_activities enable row level security;
revoke all on public.grade_request_activities from public, anon, authenticated;

create or replace function public.grade_request_inbox()
returns table (
  student_id uuid, source text, target_id uuid, teacher_id uuid,
  requested_at timestamptz, reviewed_at timestamptz, student_seen_at timestamptz, submitted_at timestamptz,
  student_name text, title text, response_text text, response_name text,
  response_path text, class_grade text, class_section text, score smallint
)
language sql stable security definer set search_path = ''
as $$
  select r.student_id, r.source, r.target_id, r.teacher_id,
    r.requested_at, r.reviewed_at, r.student_seen_at,
    case when r.source = 'assignment' then s.submitted_at else ca.responded_at end,
    coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email),
    case when r.source = 'assignment' then a.title else c.title end,
    case when r.source = 'assignment' then s.content else ca.response_text end,
    case when r.source = 'assignment' then d.name else ca.response_name end,
    case when r.source = 'content' then ca.response_path else null end,
    p.grade, p.section, g.score
  from public.grade_requests r
  join public.profiles p on p.id = r.student_id
  left join public.submissions s on r.source = 'assignment' and s.id = r.target_id and s.student_id = r.student_id
  left join public.assignments a on a.id = s.assignment_id and a.teacher_id = r.teacher_id
  left join public.documents d on d.id = s.document_id and d.owner_id = r.student_id
  left join public.class_contents c on r.source = 'content' and c.id = r.target_id and c.teacher_id = r.teacher_id
  left join public.class_content_activity ca on ca.content_id = c.id and ca.student_id = r.student_id
  left join public.student_activity_grades g on g.activity_id = r.activity_id and g.student_id = r.student_id
  where auth.uid() in (r.student_id, r.teacher_id)
    and ((r.source = 'assignment' and a.id is not null) or (r.source = 'content' and c.id is not null))
  order by r.requested_at desc
$$;
revoke all on function public.grade_request_inbox() from public, anon, authenticated;
grant execute on function public.grade_request_inbox() to authenticated;

create or replace function public.sync_grade_request_notification()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.grade_requests set reviewed_at = null, student_seen_at = null
      where activity_id = old.activity_id and student_id = old.student_id;
    return old;
  end if;
  if tg_op = 'INSERT' or new.score is distinct from old.score then
    update public.grade_requests
      set reviewed_at = case when new.score is null then null else now() end,
          student_seen_at = null
      where activity_id = new.activity_id and student_id = new.student_id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_grade_request_notification() from public, anon, authenticated;
drop trigger if exists sync_grade_request_notification on public.student_activity_grades;
create trigger sync_grade_request_notification
  after insert or update of score or delete on public.student_activity_grades
  for each row execute function public.sync_grade_request_notification();

create or replace function public.grade_requested_submission(
  p_student_id uuid, p_source text, p_target_id uuid, p_score smallint
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.grade_requests%rowtype;
  v_grade text;
  v_origin uuid;
  v_title text;
  v_activity uuid;
begin
  if p_score is null or p_score not between 0 and 20 then
    raise exception 'La nota debe estar entre 0 y 20' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher') then
    raise exception 'Solo el docente puede registrar esta nota' using errcode = '42501';
  end if;
  select * into v_request from public.grade_requests
    where student_id = p_student_id and source = p_source and target_id = p_target_id
      and teacher_id = auth.uid() for update;
  if not found then
    raise exception 'No se encontró la solicitud de este docente' using errcode = '42501';
  end if;
  select grade into v_grade from public.profiles where id = p_student_id and role = 'student';
  if nullif(v_grade, '') is null then
    raise exception 'El estudiante necesita un grado asignado para registrar la nota' using errcode = '22023';
  end if;
  if p_source = 'assignment' then
    select a.id, a.title into v_origin, v_title
      from public.submissions s join public.assignments a on a.id = s.assignment_id
      where s.id = p_target_id and s.student_id = p_student_id and a.teacher_id = auth.uid()
        and s.status in ('submitted', 'graded', 'late');
  elsif p_source = 'content' then
    select c.id, c.title into v_origin, v_title
      from public.class_contents c join public.class_content_activity ca on ca.content_id = c.id
      where c.id = p_target_id and c.teacher_id = auth.uid() and ca.student_id = p_student_id
        and ca.responded_at is not null and not c.is_private;
  end if;
  if v_origin is null then
    raise exception 'La entrega ya no está disponible para calificar' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    auth.uid()::text || p_source || v_origin::text || v_grade, 0));
  select activity_id into v_activity from public.grade_request_activities
    where source = p_source and origin_id = v_origin and teacher_id = auth.uid() and grade = v_grade;
  if v_activity is null then
    insert into public.gradebook_activities(teacher_id, grade, title)
      values (auth.uid(), v_grade, coalesce(nullif(left(btrim(regexp_replace(v_title, '<[^>]*>', '', 'g')), 120), ''), 'Trabajo'))
      returning id into v_activity;
    insert into public.grade_request_activities(source, origin_id, teacher_id, grade, activity_id)
      values (p_source, v_origin, auth.uid(), v_grade, v_activity);
  end if;
  if v_request.activity_id is not null and v_request.activity_id <> v_activity then
    raise exception 'El grado del estudiante cambió; revisa su registro antes de calificar' using errcode = '22023';
  end if;
  update public.grade_requests set activity_id = v_activity
    where student_id = p_student_id and source = p_source and target_id = p_target_id;
  insert into public.student_activity_grades(activity_id, teacher_id, student_id, score, updated_at)
    values (v_activity, auth.uid(), p_student_id, p_score, now())
    on conflict (activity_id, student_id) do update set score = excluded.score, updated_at = now();
  update public.grade_requests set reviewed_at = now(), student_seen_at = null
    where student_id = p_student_id and source = p_source and target_id = p_target_id;
end;
$$;
revoke all on function public.grade_requested_submission(uuid, text, uuid, smallint) from public, anon, authenticated;
grant execute on function public.grade_requested_submission(uuid, text, uuid, smallint) to authenticated;

create or replace function public.mark_requested_grade_seen(p_source text, p_target_id uuid, p_reviewed_at timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.grade_requests set student_seen_at = now()
    where student_id = auth.uid() and source = p_source and target_id = p_target_id
      and reviewed_at is not null and reviewed_at = p_reviewed_at;
  if not found then raise exception 'La nota cambió o ya no está disponible; vuelve a abrir la notificación' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.mark_requested_grade_seen(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.mark_requested_grade_seen(text, uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;
