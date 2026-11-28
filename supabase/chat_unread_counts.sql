-- Ejecutar después de student_groups_grade_requests.sql.
begin;

alter table public.direct_participants add column if not exists last_read_message_id uuid;

create index if not exists direct_messages_conversation_created_id_idx
  on public.direct_messages(conversation_id, created_at, id);

create or replace function public.get_direct_unread_counts()
returns table (conversation_id uuid, unread_count bigint)
language sql stable security invoker set search_path = '' as $$
  select p.conversation_id, count(m.id)
  from public.direct_participants p
  join public.direct_messages m on m.conversation_id = p.conversation_id
    and m.sender_id <> auth.uid()
    and (p.last_read_at is null or (m.created_at, m.id) >
      (p.last_read_at, coalesce(p.last_read_message_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  where p.user_id = auth.uid()
    and public.can_access_direct_conversation(p.conversation_id)
  group by p.conversation_id
$$;
revoke all on function public.get_direct_unread_counts() from public, anon;
grant execute on function public.get_direct_unread_counts() to authenticated;

create or replace function public.mark_direct_conversation_read(p_conversation_id uuid, p_message_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare seen_at timestamptz;
begin
  if auth.uid() is null or not public.can_access_direct_conversation(p_conversation_id) then
    raise exception 'Sin acceso a la conversación' using errcode = '42501';
  end if;
  select created_at into seen_at from public.direct_messages
    where id = p_message_id and conversation_id = p_conversation_id;
  if not found then
    raise exception 'Mensaje no encontrado' using errcode = '22023';
  end if;
  update public.direct_participants set last_read_at = seen_at, last_read_message_id = p_message_id
    where conversation_id = p_conversation_id and user_id = auth.uid()
      and (last_read_at is null or (last_read_at,
        coalesce(last_read_message_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)) < (seen_at, p_message_id));
end $$;
revoke all on function public.mark_direct_conversation_read(uuid,uuid) from public, anon;
grant execute on function public.mark_direct_conversation_read(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
