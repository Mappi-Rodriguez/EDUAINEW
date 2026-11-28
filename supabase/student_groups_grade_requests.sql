-- Ejecutar después de schema.sql, class_contents.sql y student_teacher_messaging.sql.
begin;

alter table public.direct_conversations
  add column if not exists group_title text check (char_length(btrim(group_title)) between 1 and 80),
  add column if not exists group_grade text,
  add column if not exists group_section text;

create or replace function public.can_access_direct_conversation(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.direct_conversations c
    join public.direct_participants me on me.conversation_id = c.id and me.user_id = auth.uid()
    join public.profiles p on p.id = me.user_id
    where c.id = p_conversation_id and (
      (c.group_title is not null and p.role = 'student'
        and p.grade = c.group_grade and p.section = c.group_section)
      or (c.group_title is null and (
        p.role <> 'student' or (
          exists (select 1 from public.direct_participants dp
            join public.profiles teacher on teacher.id = dp.user_id and teacher.role = 'teacher'
            where dp.conversation_id = c.id and dp.user_id <> auth.uid())
          and not exists (select 1 from public.direct_participants dp
            join public.profiles peer on peer.id = dp.user_id
            where dp.conversation_id = c.id and dp.user_id <> auth.uid() and peer.role <> 'teacher')
        )
      ))
    )
  )
$$;
revoke all on function public.can_access_direct_conversation(uuid) from public, anon, authenticated;
grant execute on function public.can_access_direct_conversation(uuid) to authenticated;

drop policy if exists direct_participants_read on public.direct_participants;
create policy direct_participants_read on public.direct_participants for select to authenticated
  using (public.can_access_direct_conversation(conversation_id));
drop policy if exists direct_conversation_members on public.direct_conversations;
drop policy if exists direct_conversation_insert_select on public.direct_conversations;
create policy direct_conversation_members on public.direct_conversations for select to authenticated
  using (public.can_access_direct_conversation(id));
drop policy if exists direct_messages_members on public.direct_messages;
create policy direct_messages_members on public.direct_messages for select to authenticated
  using (public.can_access_direct_conversation(conversation_id));
drop policy if exists direct_messages_send on public.direct_messages;
drop policy if exists direct_conversation_insert on public.direct_conversations;
drop policy if exists direct_participants_insert on public.direct_participants;
revoke insert, update, delete on public.direct_conversations, public.direct_participants, public.direct_messages from public, anon, authenticated;
grant select on public.direct_conversations, public.direct_participants, public.direct_messages to authenticated;

create or replace function public.create_student_group(group_name text, member_ids uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_grade text;
  v_section text;
  v_members uuid[];
  v_id uuid;
begin
  select grade, section into v_grade, v_section from public.profiles
    where id = auth.uid() and role = 'student';
  if not found or nullif(v_grade, '') is null or nullif(v_section, '') is null then
    raise exception 'Debes tener una clase asignada para crear un grupo' using errcode = '42501';
  end if;
  select array_agg(distinct member) into v_members
    from unnest(member_ids) member where member <> auth.uid();
  if group_name is null or char_length(btrim(group_name)) not between 1 and 80
    or coalesce(cardinality(v_members), 0) not between 1 and 19 then
    raise exception 'Indica un nombre y entre 1 y 19 compañeros' using errcode = '22023';
  end if;
  if (select count(*) from public.profiles p where p.id = any(v_members)
    and p.role = 'student' and p.grade = v_grade and p.section = v_section) <> cardinality(v_members) then
    raise exception 'Solo puedes incluir compañeros de tu clase actual' using errcode = '42501';
  end if;
  insert into public.direct_conversations(group_title, group_grade, group_section)
    values (btrim(group_name), v_grade, v_section) returning id into v_id;
  insert into public.direct_participants(conversation_id, user_id)
    select v_id, member from unnest(array_append(v_members, auth.uid())) member;
  return v_id;
end;
$$;
revoke all on function public.create_student_group(text, uuid[]) from public, anon, authenticated;
grant execute on function public.create_student_group(text, uuid[]) to authenticated;

create or replace function public.create_direct_conversation(other_user_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_role public.app_role;
  v_other_role public.app_role;
begin
  select role into v_role from public.profiles where id = auth.uid();
  select role into v_other_role from public.profiles where id = other_user_id;
  if v_role is null or v_other_role is null or auth.uid() = other_user_id
    or (v_role = 'student' and v_other_role <> 'teacher') then
    raise exception 'No puedes iniciar esta conversación' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    least(auth.uid()::text, other_user_id::text) || greatest(auth.uid()::text, other_user_id::text), 0));
  select c.id into v_id from public.direct_conversations c
    join public.direct_participants p1 on p1.conversation_id = c.id and p1.user_id = auth.uid()
    join public.direct_participants p2 on p2.conversation_id = c.id and p2.user_id = other_user_id
    where c.group_title is null
      and (select count(*) from public.direct_participants p where p.conversation_id = c.id) = 2
    order by c.created_at limit 1;
  if v_id is null then
    insert into public.direct_conversations default values returning id into v_id;
    insert into public.direct_participants(conversation_id, user_id) values (v_id, auth.uid()), (v_id, other_user_id);
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_direct_conversation(uuid) from public, anon, authenticated;
grant execute on function public.create_direct_conversation(uuid) to authenticated;

create or replace function public.send_direct_message(
  target_conversation_id uuid, message_content text, attached_document_id uuid default null
) returns public.direct_messages language plpgsql security definer set search_path = ''
as $$
declare
  v_message public.direct_messages;
begin
  if not public.can_access_direct_conversation(target_conversation_id) then
    raise exception 'No tienes acceso a esta conversación' using errcode = '42501';
  end if;
  if message_content is null or char_length(btrim(message_content)) not between 1 and 10000 then
    raise exception 'El mensaje debe tener entre 1 y 10000 caracteres' using errcode = '22023';
  end if;
  if attached_document_id is not null and not exists (
    select 1 from public.documents where id = attached_document_id and owner_id = auth.uid()
  ) then
    raise exception 'No puedes adjuntar ese documento' using errcode = '42501';
  end if;
  insert into public.direct_messages(conversation_id, sender_id, content, document_id)
    values (target_conversation_id, auth.uid(), btrim(message_content), attached_document_id) returning * into v_message;
  return v_message;
end;
$$;
revoke all on function public.send_direct_message(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid) to authenticated;

create table if not exists public.grade_requests (
  student_id uuid not null references public.profiles(id) on delete cascade,
  source text not null check (source in ('assignment', 'content')),
  target_id uuid not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid not null references public.direct_messages(id),
  requested_at timestamptz not null default now(),
  primary key (student_id, source, target_id)
);
alter table public.grade_requests enable row level security;
drop policy if exists grade_requests_read on public.grade_requests;
create policy grade_requests_read on public.grade_requests for select to authenticated
  using (auth.uid() = student_id or auth.uid() = teacher_id);
revoke all on public.grade_requests from public, anon, authenticated;
grant select on public.grade_requests to authenticated;

create or replace function public.request_submission_grade(p_source text, p_target_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_teacher uuid;
  v_title text;
  v_conversation uuid;
  v_message uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    raise exception 'Solo un estudiante puede solicitar su nota' using errcode = '42501';
  end if;
  if p_source = 'assignment' then
    select a.teacher_id, a.title into v_teacher, v_title
      from public.submissions s join public.assignments a on a.id = s.assignment_id
      where s.id = p_target_id and s.student_id = auth.uid() and s.status in ('submitted', 'graded', 'late');
  elsif p_source = 'content' then
    select c.teacher_id, c.title into v_teacher, v_title
      from public.class_content_activity a join public.class_contents c on c.id = a.content_id
      join public.profiles p on p.id = auth.uid() and p.grade = c.class_grade and p.section = c.class_section
      where a.content_id = p_target_id and a.student_id = auth.uid() and a.responded_at is not null and not c.is_private;
  else
    raise exception 'Tipo de entrega inválido' using errcode = '22023';
  end if;
  if v_teacher is null then
    raise exception 'No se encontró una entrega tuya disponible' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_source || p_target_id::text, 0));
  select message_id into v_message from public.grade_requests
    where student_id = auth.uid() and source = p_source and target_id = p_target_id;
  if v_message is not null then return v_message; end if;
  v_conversation := public.create_direct_conversation(v_teacher);
  insert into public.direct_messages(conversation_id, sender_id, content)
    values (v_conversation, auth.uid(), 'Solicitud de nota / Grade request: ' || left(regexp_replace(v_title, '<[^>]*>', '', 'g'), 300))
    returning id into v_message;
  insert into public.grade_requests(student_id, source, target_id, teacher_id, message_id)
    values (auth.uid(), p_source, p_target_id, v_teacher, v_message);
  return v_message;
end;
$$;
revoke all on function public.request_submission_grade(text, uuid) from public, anon, authenticated;
grant execute on function public.request_submission_grade(text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
