-- Ejecutar después de workspace.sql. No elimina borradores ni entregas.
begin;

alter table public.class_contents
  add column if not exists workspace_ai_mode text not null default 'kora'
    check (workspace_ai_mode in ('kora', 'allowed', 'limited', 'none')),
  add column if not exists workspace_ai_limit integer,
  add column if not exists workspace_ai_context text not null default ''
    check (char_length(workspace_ai_context) <= 20000);

alter table public.class_contents drop constraint if exists workspace_ai_limit_valid;
alter table public.class_contents add constraint workspace_ai_limit_valid check (
  (workspace_ai_mode = 'limited' and workspace_ai_limit is not null and workspace_ai_limit between 1 and 1000)
  or (workspace_ai_mode <> 'limited' and workspace_ai_limit is null)
);

create table if not exists public.workspace_kora_queries (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.class_contents(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 2000),
  answer text check (char_length(answer) <= 12000),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'completed' and answer is not null and char_length(btrim(answer)) > 0)
    or (status <> 'completed' and answer is null))
);
create index if not exists workspace_kora_lookup
  on public.workspace_kora_queries(content_id, student_id, created_at desc);
alter table public.workspace_kora_queries enable row level security;
drop policy if exists workspace_kora_read on public.workspace_kora_queries;
create policy workspace_kora_read on public.workspace_kora_queries for select to authenticated
using (exists (
  select 1 from public.class_contents c
  join public.profiles p on p.id = auth.uid()
  where c.id = content_id and (
    (c.teacher_id = p.id and p.role = 'teacher')
    or (student_id = p.id and p.role = 'student' and not c.is_private
      and p.grade = c.class_grade and p.section = c.class_section)
  )
));
revoke all on public.workspace_kora_queries from public, anon, authenticated;
grant select on public.workspace_kora_queries to authenticated;
grant all on public.workspace_kora_queries to service_role;

-- Solo el backend puede reservar consultas; no se confía en un contador del navegador.
create or replace function public.begin_workspace_kora(p_content_id uuid, p_student_id uuid, p_question text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_mode text;
  v_limit integer;
  v_id uuid;
begin
  if p_question is null or char_length(btrim(p_question)) not between 1 and 2000 then
    raise exception 'Consulta inválida' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_content_id::text || p_student_id::text, 0));
  select c.workspace_ai_mode, c.workspace_ai_limit into v_mode, v_limit
  from public.class_contents c
  join public.profiles p on p.id = p_student_id and p.role = 'student'
    and p.grade = c.class_grade and p.section = c.class_section
  where c.id = p_content_id and not c.is_private
  for share of c, p;
  if not found then
    raise exception 'No tienes acceso a esta actividad' using errcode = '42501';
  end if;
  if v_mode = 'none' then
    raise exception 'El docente desactivó la IA en esta actividad' using errcode = '42501';
  end if;
  update public.workspace_kora_queries
    set status = 'failed', completed_at = clock_timestamp()
    where content_id = p_content_id and student_id = p_student_id
      and status = 'pending' and created_at < now() - interval '2 minutes';
  if exists (select 1 from public.workspace_kora_queries
    where content_id = p_content_id and student_id = p_student_id and status = 'pending') then
    raise exception 'Espera a que termine tu consulta anterior' using errcode = '54000';
  end if;
  if (select count(*) from public.workspace_kora_queries where content_id = p_content_id
    and student_id = p_student_id and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Espera un minuto antes de consultar nuevamente' using errcode = '54000';
  end if;
  if v_mode = 'limited' and (select count(*) from public.workspace_kora_queries
    where content_id = p_content_id and student_id = p_student_id and status in ('completed', 'pending')) >= v_limit then
    raise exception 'Alcanzaste el límite de consultas de esta actividad' using errcode = '54000';
  end if;
  insert into public.workspace_kora_queries (content_id, student_id, question)
    values (p_content_id, p_student_id, btrim(p_question)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.begin_workspace_kora(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.begin_workspace_kora(uuid, uuid, text) to service_role;

create or replace function public.complete_workspace_kora(p_query_id uuid, p_answer text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_answer is null or char_length(btrim(p_answer)) not between 1 and 12000 then
    raise exception 'Respuesta de Kora inválida' using errcode = '22023';
  end if;
  update public.workspace_kora_queries q
  set answer = p_answer, status = 'completed', completed_at = clock_timestamp()
  from public.class_contents c, public.profiles p
  where q.id = p_query_id and q.status = 'pending'
    and q.created_at > now() - interval '2 minutes'
    and c.id = q.content_id and not c.is_private and c.workspace_ai_mode <> 'none'
    and p.id = q.student_id and p.role = 'student'
    and p.grade = c.class_grade and p.section = c.class_section;
  if not found then
    raise exception 'La consulta expiró o cambió el acceso a la actividad' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.complete_workspace_kora(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_workspace_kora(uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
