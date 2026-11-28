-- Requiere class_content_archive.sql. Todos los datos de prueba se revierten.
begin;
do $$
declare
  teacher uuid := gen_random_uuid();
  student uuid := gen_random_uuid();
  activity uuid := gen_random_uuid();
  draft_activity uuid := gen_random_uuid();
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (teacher, teacher::text || '@example.invalid', '{}'::jsonb),
    (student, student::text || '@example.invalid', '{}'::jsonb);
  update public.profiles set role = 'teacher' where id = teacher;
  update public.profiles set grade = 'test', section = 'test' where id = student;
  insert into public.class_contents(id, teacher_id, class_grade, class_section, term, title, is_private)
    values (activity, teacher, 'test', 'test', 1, 'Test', false),
           (draft_activity, teacher, 'test', 'test', 1, 'Draft', true);
  insert into public.workspace_drafts(content_id, student_id, answer_text)
    values (activity, student, 'Conservar');
  insert into public.class_content_activity(content_id, student_id, response_text, responded_at)
    values (activity, student, 'Entrega', clock_timestamp());

  perform set_config('request.jwt.claim.sub', student::text, true);
  begin
    perform public.set_class_content_archived(activity, true);
    raise exception 'Un estudiante pudo archivar la actividad';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', teacher::text, true);
  perform public.set_class_content_archived(activity, true);
  if not exists (select 1 from public.class_contents where id = activity and is_private
    and archived_at is not null and archived_was_private = false) then
    raise exception 'La actividad publicada no se archivó correctamente';
  end if;
  if not exists (select 1 from public.workspace_drafts where content_id = activity and answer_text = 'Conservar')
    or not exists (select 1 from public.class_content_activity where content_id = activity and response_text = 'Entrega') then
    raise exception 'Se perdieron datos al archivar';
  end if;
  begin
    update public.class_contents set is_private = false where id = activity;
    raise exception 'Se pudo publicar una actividad archivada';
  exception when check_violation then null; end;
  perform public.set_class_content_archived(activity, false);
  if not exists (select 1 from public.class_contents where id = activity and not is_private
    and archived_at is null and archived_was_private is null) then
    raise exception 'No se restauró la visibilidad publicada';
  end if;
  perform public.set_class_content_archived(draft_activity, true);
  perform public.set_class_content_archived(draft_activity, false);
  if not exists (select 1 from public.class_contents where id = draft_activity and is_private and archived_at is null) then
    raise exception 'No se conservó la privacidad del borrador';
  end if;
end $$;
rollback;
