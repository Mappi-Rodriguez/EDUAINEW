-- Ejecutar después de workspace.sql, gradebook.sql y grade_request_notifications.sql.
-- Conserva la nota más reciente cuando ya existe una nota para la misma actividad.
begin;

alter table public.workspace_reviews alter column score drop not null;

create or replace function public.sync_workspace_gradebook(
  p_content_id uuid, p_student_id uuid, p_teacher_id uuid, p_score smallint, p_reviewed_at timestamptz, p_force boolean
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_grade text;
  v_title text;
  v_activity uuid;
  v_linked uuid;
  v_existing_score smallint;
  v_existing_updated timestamptz;
begin
  select c.class_grade, c.title into v_grade, v_title
  from public.class_contents c
  join public.profiles s on s.id = p_student_id and s.role = 'student'
    and s.grade = c.class_grade and s.section = c.class_section
  where c.id = p_content_id and c.teacher_id = p_teacher_id;
  if v_grade is null then
    raise exception 'Revisa la clase asignada al estudiante antes de incorporar su nota de Workspace'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_student_id::text || 'content' || p_content_id::text, 0));
  select activity_id into v_linked from public.grade_requests
    where student_id = p_student_id and source = 'content' and target_id = p_content_id
      and teacher_id = p_teacher_id for update;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_teacher_id::text || 'content' || p_content_id::text || v_grade, 0));

  select activity_id into v_activity from public.grade_request_activities
    where source = 'content' and origin_id = p_content_id and teacher_id = p_teacher_id and grade = v_grade;
  if v_activity is null then
    insert into public.gradebook_activities(teacher_id, grade, title)
      values (p_teacher_id, v_grade, coalesce(nullif(left(btrim(regexp_replace(v_title, '<[^>]*>', '', 'g')), 120), ''), 'Trabajo'))
      returning id into v_activity;
    insert into public.grade_request_activities(source, origin_id, teacher_id, grade, activity_id)
      values ('content', p_content_id, p_teacher_id, v_grade, v_activity);
  end if;
  if v_linked is not null and v_linked <> v_activity then
    raise exception 'La solicitud de nota pertenece a otro registro; revisa la clase del estudiante'
      using errcode = '22023';
  end if;
  update public.grade_requests set activity_id = v_activity
    where student_id = p_student_id and source = 'content' and target_id = p_content_id
      and teacher_id = p_teacher_id;

  select score, updated_at into v_existing_score, v_existing_updated
    from public.student_activity_grades
    where activity_id = v_activity and student_id = p_student_id for update;
  if p_force or v_existing_updated is null or v_existing_updated < p_reviewed_at then
    insert into public.student_activity_grades(activity_id, teacher_id, student_id, score, updated_at)
      values (v_activity, p_teacher_id, p_student_id, p_score, p_reviewed_at)
      on conflict (activity_id, student_id) do update
        set score = excluded.score, updated_at = excluded.updated_at;
    update public.grade_requests set reviewed_at = p_reviewed_at, student_seen_at = null
      where student_id = p_student_id and source = 'content' and target_id = p_content_id
        and teacher_id = p_teacher_id;
  else
    update public.grade_requests
      set reviewed_at = case when v_existing_score is null then null else coalesce(reviewed_at, v_existing_updated) end
      where student_id = p_student_id and source = 'content' and target_id = p_content_id
        and teacher_id = p_teacher_id;
    update public.workspace_reviews set score = v_existing_score, reviewed_at = v_existing_updated
      where content_id = p_content_id and student_id = p_student_id
        and submission_path = (select response_path from public.class_content_activity
          where content_id = p_content_id and student_id = p_student_id);
  end if;
end;
$$;
revoke all on function public.sync_workspace_gradebook(uuid, uuid, uuid, smallint, timestamptz, boolean) from public, anon, authenticated;

create or replace function public.review_workspace_and_gradebook(
  p_content_id uuid, p_student_id uuid, p_submission_path text, p_score integer, p_feedback text
) returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  v_reviewed_at timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.class_contents c
    join public.profiles t on t.id = auth.uid() and t.role = 'teacher'
    where c.id = p_content_id and c.teacher_id = auth.uid()
  ) then
    raise exception 'No tienes permiso para calificar esta actividad' using errcode = '42501';
  end if;
  if p_score is null or p_score < 0 or p_score > 20 then
    raise exception 'Calificación inválida' using errcode = '22023';
  end if;
  perform public.sync_workspace_gradebook(p_content_id, p_student_id, auth.uid(), p_score::smallint, clock_timestamp(), true);
  v_reviewed_at := public.review_workspace(p_content_id, p_student_id, p_submission_path, p_score, p_feedback);
  update public.grade_requests set reviewed_at = v_reviewed_at, student_seen_at = null
    where student_id = p_student_id and source = 'content' and target_id = p_content_id and teacher_id = auth.uid();
  return v_reviewed_at;
end;
$$;
revoke all on function public.review_workspace(uuid, uuid, text, integer, text) from public, anon, authenticated;
revoke all on function public.review_workspace_and_gradebook(uuid, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.review_workspace_and_gradebook(uuid, uuid, text, integer, text) to authenticated;

create or replace function public.sync_workspace_review_score()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_activity uuid;
  v_student uuid;
  v_score smallint;
begin
  if tg_op = 'DELETE' then
    v_activity := old.activity_id; v_student := old.student_id; v_score := null;
  else
    v_activity := new.activity_id; v_student := new.student_id; v_score := new.score;
  end if;
  update public.workspace_reviews r
    set score = v_score, reviewed_at = clock_timestamp()
    from public.grade_request_activities m, public.class_content_activity a
    where m.activity_id = v_activity and m.source = 'content'
      and r.content_id = m.origin_id and r.student_id = v_student
      and a.content_id = r.content_id and a.student_id = r.student_id
      and (v_score is null or a.response_path = r.submission_path)
      and r.score is distinct from v_score;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.sync_workspace_review_score() from public, anon, authenticated;
drop trigger if exists sync_workspace_review_score on public.student_activity_grades;
create trigger sync_workspace_review_score
  after insert or update of score or delete on public.student_activity_grades
  for each row execute function public.sync_workspace_review_score();

create or replace function public.clear_workspace_reviews_for_deleted_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.workspace_reviews r set score = null, reviewed_at = clock_timestamp()
    from public.grade_request_activities m
    where m.activity_id = old.id and m.source = 'content' and r.content_id = m.origin_id
      and exists (select 1 from public.student_activity_grades g
        where g.activity_id = old.id and g.student_id = r.student_id)
      and r.score is not null;
  return old;
end;
$$;
revoke all on function public.clear_workspace_reviews_for_deleted_activity() from public, anon, authenticated;
drop trigger if exists clear_workspace_reviews_for_deleted_activity on public.gradebook_activities;
create trigger clear_workspace_reviews_for_deleted_activity before delete on public.gradebook_activities
  for each row execute function public.clear_workspace_reviews_for_deleted_activity();

do $$
declare review record;
begin
  for review in
    select r.content_id, r.student_id, c.teacher_id, r.score, r.reviewed_at
    from public.workspace_reviews r join public.class_contents c on c.id = r.content_id
    where r.score is not null
    order by r.content_id, r.student_id
  loop
    perform public.sync_workspace_gradebook(review.content_id, review.student_id, review.teacher_id, review.score, review.reviewed_at, false);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
commit;
