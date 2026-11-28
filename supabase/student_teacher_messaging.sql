drop policy if exists "direct_conversation_members" on public.direct_conversations;
create policy "direct_conversation_members" on public.direct_conversations for select using (
  exists (
    select 1
    from public.direct_participants p
    where p.conversation_id = id and p.user_id = auth.uid()
  )
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);

drop policy if exists "direct_messages_members" on public.direct_messages;
create policy "direct_messages_members" on public.direct_messages for select using (
  exists (
    select 1
    from public.direct_participants p
    where p.conversation_id = direct_messages.conversation_id and p.user_id = auth.uid()
  )
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = direct_messages.conversation_id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = direct_messages.conversation_id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);

drop policy if exists "direct_messages_send" on public.direct_messages;
create policy "direct_messages_send" on public.direct_messages for insert with check (
  auth.uid() = sender_id
  and exists (
    select 1
    from public.direct_participants p
    where p.conversation_id = direct_messages.conversation_id and p.user_id = auth.uid()
  )
  and (
    not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
    or (
      exists (
        select 1
        from public.direct_participants p
        join public.profiles t on t.id = p.user_id and t.role = 'teacher'
        where p.conversation_id = direct_messages.conversation_id
      )
      and not exists (
        select 1
        from public.direct_participants p
        join public.profiles peer on peer.id = p.user_id
        where p.conversation_id = direct_messages.conversation_id
          and p.user_id <> auth.uid()
          and peer.role <> 'teacher'
      )
    )
  )
);

drop policy if exists "direct_conversation_insert" on public.direct_conversations;
create policy "direct_conversation_insert" on public.direct_conversations for insert with check (
  auth.uid() is not null
  and not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
);

drop policy if exists "direct_participants_insert" on public.direct_participants;
create policy "direct_participants_insert" on public.direct_participants for insert with check (
  auth.uid() is not null
  and not exists (select 1 from public.profiles s where s.id = auth.uid() and s.role = 'student')
);

create or replace function public.create_direct_conversation(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  nueva_conversacion uuid;
  rol_actual public.app_role;
  rol_destinatario public.app_role;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if auth.uid() = other_user_id then
    raise exception 'No puedes crear una conversación contigo mismo';
  end if;

  select role into rol_actual from public.profiles where id = auth.uid();
  select role into rol_destinatario from public.profiles where id = other_user_id;
  if rol_actual is null or rol_destinatario is null then
    raise exception 'No se encontró uno de los participantes';
  end if;
  if rol_actual = 'student' and rol_destinatario <> 'teacher' then
    raise exception 'Los estudiantes solo pueden iniciar conversaciones con docentes';
  end if;

  select dc.id into nueva_conversacion
  from public.direct_conversations dc
  join public.direct_participants p1 on p1.conversation_id = dc.id
  join public.direct_participants p2 on p2.conversation_id = dc.id
  where p1.user_id = auth.uid()
    and p2.user_id = other_user_id
  limit 1;

  if nueva_conversacion is not null then
    return nueva_conversacion;
  end if;

  insert into public.direct_conversations default values
  returning id into nueva_conversacion;

  insert into public.direct_participants (conversation_id, user_id)
  values
    (nueva_conversacion, auth.uid()),
    (nueva_conversacion, other_user_id);

  return nueva_conversacion;
end;
$$;

create or replace function public.send_direct_message(
  target_conversation_id uuid,
  message_content text,
  attached_document_id uuid default null
)
returns public.direct_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  nuevo_mensaje public.direct_messages;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if not exists (
    select 1
    from public.direct_participants
    where conversation_id = target_conversation_id
      and user_id = auth.uid()
  ) then
    raise exception 'No eres participante de esta conversación';
  end if;

  if exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'student'
  ) and (
    not exists (
      select 1
      from public.direct_participants p
      join public.profiles teacher on teacher.id = p.user_id and teacher.role = 'teacher'
      where p.conversation_id = target_conversation_id
    )
    or exists (
      select 1
      from public.direct_participants p
      join public.profiles peer on peer.id = p.user_id
      where p.conversation_id = target_conversation_id
        and p.user_id <> auth.uid()
        and peer.role <> 'teacher'
    )
  ) then
    raise exception 'Los estudiantes solo pueden enviar mensajes a docentes';
  end if;

  insert into public.direct_messages (
    conversation_id,
    sender_id,
    content,
    document_id
  )
  values (
    target_conversation_id,
    auth.uid(),
    message_content,
    attached_document_id
  )
  returning * into nuevo_mensaje;

  return nuevo_mensaje;
end;
$$;

grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';
