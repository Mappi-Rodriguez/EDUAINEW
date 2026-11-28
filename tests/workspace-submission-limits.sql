-- Requiere workspace_submission_limits.sql. Todos los datos de prueba se revierten.
begin;
do $$
declare
  student uuid := gen_random_uuid();
  activity uuid := gen_random_uuid();
  legacy_activity uuid := gen_random_uuid();
  path1 text;
  path2 text;
  path3 text;
  limits public.workspace_submission_limits%rowtype;
begin
  insert into auth.users(id, email, raw_user_meta_data)
    values (student, student::text || '@example.invalid', '{}'::jsonb);
  update public.profiles set grade = 'test', section = 'test' where id = student;
  insert into public.class_contents(id, teacher_id, class_grade, class_section, term, title)
    values (activity, student, 'test', 'test', 1, 'Test'),
           (legacy_activity, student, 'test', 'test', 1, 'Legacy test');
  perform set_config('request.jwt.claim.sub', student::text, true);
  path1 := student::text || '/' || activity::text || '/workspace/first.pdf';
  path2 := student::text || '/' || activity::text || '/workspace/second.pdf';
  path3 := student::text || '/' || activity::text || '/workspace/third.pdf';
  insert into storage.objects(bucket_id, name) values
    ('class-submissions', path1), ('class-submissions', path2), ('class-submissions', path3);
  perform * from public.save_workspace_draft_annotated(activity, 'first', '[]'::jsonb, 0);
  perform public.submit_workspace_annotated(activity, 1, path1);

  select * into strict limits from public.workspace_submission_limits where content_id = activity and student_id = student;
  if limits.edit_rounds <> 0 or limits.editing then raise exception 'El primer envío debe iniciar sin rondas usadas'; end if;
  begin
    perform * from public.save_workspace_draft_annotated(activity, 'blocked', '[]'::jsonb, 1);
    raise exception 'No se bloqueó la edición sin iniciar ronda';
  exception when insufficient_privilege then null; end;
  begin
    update public.class_content_activity set response_text = 'blocked'
      where content_id = activity and student_id = student;
    raise exception 'No se bloqueó la modificación directa de la entrega';
  exception when insufficient_privilege then null; end;

  update public.workspace_submission_limits set first_submitted_at = clock_timestamp() - interval '10 minutes'
    where content_id = activity and student_id = student;
  begin
    perform public.begin_workspace_edit(activity);
    raise exception 'Se permitió iniciar después del plazo';
  exception when insufficient_privilege then null; end;
  update public.workspace_submission_limits set first_submitted_at = clock_timestamp()
    where content_id = activity and student_id = student;

  perform public.begin_workspace_edit(activity);
  perform public.begin_workspace_edit(activity);
  select * into strict limits from public.workspace_submission_limits where content_id = activity and student_id = student;
  if limits.edit_rounds <> 1 or not limits.editing then raise exception 'La ronda activa debe reanudarse sin gastar otra'; end if;
  update public.workspace_submission_limits set first_submitted_at = clock_timestamp() - interval '10 minutes'
    where content_id = activity and student_id = student;
  begin
    perform * from public.save_workspace_draft_annotated(activity, 'expired', '[]'::jsonb, 1);
    raise exception 'Se permitió guardar después del plazo';
  exception when insufficient_privilege then null; end;
  begin
    perform public.submit_workspace_annotated(activity, 1, path2);
    raise exception 'Se permitió reenviar después del plazo';
  exception when insufficient_privilege then null; end;
  update public.workspace_submission_limits set first_submitted_at = clock_timestamp()
    where content_id = activity and student_id = student;
  perform * from public.save_workspace_draft_annotated(activity, 'edit one', '[]'::jsonb, 1);
  perform * from public.save_workspace_draft_annotated(activity, 'edit one again', '[]'::jsonb, 2);
  perform public.submit_workspace_annotated(activity, 3, path2);
  select * into strict limits from public.workspace_submission_limits where content_id = activity and student_id = student;
  if limits.edit_rounds <> 1 or limits.editing then raise exception 'El reenvío debe cerrar la ronda'; end if;
  perform public.begin_workspace_edit(activity);
  perform * from public.save_workspace_draft_annotated(activity, 'edit two', '[]'::jsonb, 3);
  perform public.submit_workspace_annotated(activity, 4, path3);
  if (select response_path from public.class_content_activity where content_id = activity and student_id = student) <> path3 then
    raise exception 'No se conservó la última entrega';
  end if;
  begin
    perform public.begin_workspace_edit(activity);
    raise exception 'Se permitió una tercera ronda';
  exception when insufficient_privilege then null; end;

  insert into public.workspace_drafts(content_id, student_id) values (legacy_activity, student);
  insert into public.class_content_activity(content_id, student_id, response_text, responded_at)
    values (legacy_activity, student, 'legacy', clock_timestamp());
  update public.class_content_activity
    set response_path = student::text || '/' || legacy_activity::text || '/workspace/old.pdf'
    where content_id = legacy_activity and student_id = student;
  if exists (select 1 from public.workspace_submission_limits where content_id = legacy_activity and student_id = student) then
    raise exception 'Se restringió una entrega anterior';
  end if;
end $$;
rollback;
