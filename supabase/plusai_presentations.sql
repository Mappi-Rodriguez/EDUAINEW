begin;

create table if not exists public.plusai_presentations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  topic_id text not null,
  language text not null check (language in ('es', 'en')),
  slide_count smallint not null check (slide_count between 1 and 30),
  status text not null default 'starting' check (status in ('starting','processing','generated','failed','unknown')),
  provider_id text,
  slides jsonb,
  download_url text,
  error_code text,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);
create index if not exists plusai_user_created_idx on public.plusai_presentations(user_id, created_at desc);
alter table public.plusai_presentations enable row level security;
revoke all on public.plusai_presentations from public, anon, authenticated;
grant select on public.plusai_presentations to authenticated;
grant all on public.plusai_presentations to service_role;

drop policy if exists plusai_owner_read on public.plusai_presentations;
create policy plusai_owner_read on public.plusai_presentations for select to authenticated using (
  user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

create or replace function public.begin_plusai_presentation(
  p_user_id uuid, p_request_id uuid, p_topic_id text, p_language text, p_slide_count integer
) returns table (job_id uuid, is_new boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  existing_id uuid;
begin
  if p_request_id is null or p_language is null or p_language not in ('es','en')
    or p_slide_count is null or p_slide_count not between 1 and 30
    or p_topic_id is null or p_topic_id not in (
      'cells','dna','ecosystems','photosynthesis','fractions','equations','geometry','newton','energy','solar-system','climate','water'
    ) then
    raise exception 'Solicitud inválida' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('plusai:' || p_user_id::text, 0));
  if not exists (select 1 from public.profiles where id = p_user_id and role = 'teacher') then
    raise exception 'Solo docentes' using errcode = '42501';
  end if;
  select id into existing_id from public.plusai_presentations where user_id = p_user_id and request_id = p_request_id;
  if found then
    return query select existing_id, false;
    return;
  end if;
  update public.plusai_presentations set status = 'unknown', error_code = 'interrupted'
    where user_id = p_user_id and status in ('starting','processing') and created_at < now() - interval '15 minutes';
  if exists (select 1 from public.plusai_presentations where user_id = p_user_id and status in ('starting','processing')) then
    raise exception 'Ya hay una presentación en proceso' using errcode = '55000';
  end if;
  if (select count(*) from public.plusai_presentations where user_id = p_user_id
    and created_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')) >= 4 then
    raise exception 'Límite de 4 intentos diarios (UTC)' using errcode = '54000';
  end if;
  insert into public.plusai_presentations(user_id,request_id,topic_id,language,slide_count)
    values (p_user_id,p_request_id,p_topic_id,p_language,p_slide_count) returning id into existing_id;
  return query select existing_id, true;
end $$;
revoke all on function public.begin_plusai_presentation(uuid,uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.begin_plusai_presentation(uuid,uuid,text,text,integer) to service_role;
notify pgrst, 'reload schema';
commit;
