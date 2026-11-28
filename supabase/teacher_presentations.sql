begin;

create or replace function public.valid_presentation_deck(p_deck jsonb, p_count integer)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  slide jsonb;
  bullet jsonb;
begin
  if p_deck is null or jsonb_typeof(p_deck) <> 'object' or p_count is null or p_count not between 1 and 30 then return false; end if;
  if (p_deck - 'title' - 'slides') <> '{}'::jsonb or jsonb_typeof(p_deck->'title') is distinct from 'string'
    or (p_deck->>'title') !~ '[^[:space:]]' or length(p_deck->>'title') > 100
    or jsonb_typeof(p_deck->'slides') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_deck->'slides') <> p_count then return false; end if;
  for slide in select value from jsonb_array_elements(p_deck->'slides') loop
    if jsonb_typeof(slide) <> 'object' then return false; end if;
    if (slide - 'title' - 'bullets' - 'image_path') <> '{}'::jsonb or jsonb_typeof(slide->'title') is distinct from 'string'
      or (slide->>'title') !~ '[^[:space:]]' or length(slide->>'title') > 80
      or jsonb_typeof(slide->'bullets') is distinct from 'array' then return false; end if;
    if jsonb_array_length(slide->'bullets') not between 1 and 3 then return false; end if;
    if slide ? 'image_path' then
      if jsonb_typeof(slide->'image_path') is distinct from 'string'
        or (slide->>'image_path') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/presentations/[0-9a-f-]{36}\.jpg$'
        then return false; end if;
    end if;
    for bullet in select value from jsonb_array_elements(slide->'bullets') loop
      if jsonb_typeof(bullet) <> 'string' or (bullet #>> '{}') !~ '[^[:space:]]'
        or length(bullet #>> '{}') > 160 then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

create table if not exists public.teacher_presentations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  topic_id text not null,
  language text not null check (language in ('es','en')),
  slide_count smallint not null check (slide_count between 1 and 30),
  status text not null default 'pending' check (status in ('pending','completed','failed')),
  deck jsonb,
  theme text not null default 'blue',
  version integer not null default 0 check (version >= 0),
  error_code text,
  created_at timestamptz not null default now(),
  unique (user_id,request_id),
  check (case when status = 'completed' then public.valid_presentation_deck(deck,slide_count) else deck is null end)
);
alter table public.teacher_presentations add column if not exists deleted_at timestamptz;
alter table public.teacher_presentations drop constraint if exists teacher_presentations_theme_check;
alter table public.teacher_presentations add constraint teacher_presentations_theme_check
  check (theme in ('blue','violet','forest','ocean','sunset','rose','gold','midnight'));
create index if not exists teacher_presentations_user_created_idx on public.teacher_presentations(user_id,created_at desc);
alter table public.teacher_presentations enable row level security;
revoke all on public.teacher_presentations from public, anon, authenticated;
grant select on public.teacher_presentations to authenticated;
grant all on public.teacher_presentations to service_role;
drop policy if exists teacher_presentations_owner_read on public.teacher_presentations;
create policy teacher_presentations_owner_read on public.teacher_presentations for select to authenticated using (
  user_id = auth.uid() and deleted_at is null
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

create or replace function public.begin_teacher_presentation(
  p_user_id uuid, p_request_id uuid, p_topic_id text, p_language text, p_slide_count integer
) returns table (job_id uuid, is_new boolean)
language plpgsql security definer set search_path = '' as $$
declare existing_id uuid;
begin
  if p_user_id is null or p_request_id is null or p_language is null or p_language not in ('es','en')
    or p_slide_count is null or p_slide_count not between 1 and 30 or p_topic_id is null
    or p_topic_id not in ('cells','dna','ecosystems','photosynthesis','fractions','equations','geometry','newton','energy','solar-system','climate','water') then
    raise exception 'Solicitud inválida' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('presentations:' || p_user_id::text,0));
  if not exists (select 1 from public.profiles where id = p_user_id and role = 'teacher') then
    raise exception 'Solo docentes' using errcode = '42501';
  end if;
  select id into existing_id from public.teacher_presentations where user_id = p_user_id and request_id = p_request_id;
  if found then return query select existing_id,false; return; end if;
  update public.teacher_presentations set status = 'failed',error_code = 'interrupted'
    where user_id = p_user_id and status = 'pending' and created_at < now() - interval '5 minutes';
  if exists (select 1 from public.teacher_presentations where user_id = p_user_id and status = 'pending') then
    raise exception 'Ya hay una presentación en proceso' using errcode = '55000';
  end if;
  if (select count(*) from public.teacher_presentations where user_id = p_user_id
    and created_at >= (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')) >= 4 then
    raise exception 'Límite de 4 intentos diarios (UTC)' using errcode = '54000';
  end if;
  insert into public.teacher_presentations(user_id,request_id,topic_id,language,slide_count)
    values (p_user_id,p_request_id,p_topic_id,p_language,p_slide_count) returning id into existing_id;
  return query select existing_id,true;
end $$;
revoke all on function public.begin_teacher_presentation(uuid,uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.begin_teacher_presentation(uuid,uuid,text,text,integer) to service_role;

create or replace function public.save_teacher_presentation(p_id uuid,p_deck jsonb,p_theme text,p_expected_version integer)
returns public.teacher_presentations language plpgsql security definer set search_path = '' as $$
declare saved public.teacher_presentations;
begin
  select * into saved from public.teacher_presentations where id = p_id and user_id = auth.uid() and deleted_at is null for update;
  if not found or not exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher') then
    raise exception 'Sin acceso a la presentación' using errcode = '42501';
  end if;
  if saved.status <> 'completed' or p_theme is null or p_theme not in ('blue','violet','forest','ocean','sunset','rose','gold','midnight')
    or not public.valid_presentation_deck(p_deck,saved.slide_count) then
    raise exception 'Contenido inválido' using errcode = '22023';
  end if;
  if p_expected_version is distinct from saved.version then
    raise exception 'La presentación cambió en otra sesión. Vuelve a abrirla antes de guardar.' using errcode = '40001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_deck->'slides') s
    where s ? 'image_path' and (
      split_part(s->>'image_path','/',1) <> auth.uid()::text
      or not exists (select 1 from storage.objects o where o.bucket_id = 'eduai-documents' and o.name = s->>'image_path')
    )
  ) then
    raise exception 'Imagen no disponible o sin permiso' using errcode = '42501';
  end if;
  update public.teacher_presentations set deck = p_deck,theme = p_theme,version = version + 1
    where id = saved.id returning * into saved;
  return saved;
end $$;
revoke all on function public.save_teacher_presentation(uuid,jsonb,text,integer) from public, anon;
grant execute on function public.save_teacher_presentation(uuid,jsonb,text,integer) to authenticated;

create or replace function public.delete_teacher_presentation(p_id uuid,p_expected_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare saved public.teacher_presentations;
begin
  select * into saved from public.teacher_presentations where id = p_id and user_id = auth.uid() for update;
  if not found or not exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher') then
    raise exception 'Sin acceso a la presentación' using errcode = '42501';
  end if;
  if saved.deleted_at is not null then return saved.id; end if;
  if saved.status = 'pending' then
    raise exception 'Espera a que termine la generación' using errcode = '55000';
  end if;
  if p_expected_version is distinct from saved.version then
    raise exception 'La presentación cambió en otra sesión' using errcode = '40001';
  end if;
  update public.teacher_presentations set deleted_at = now(),deck = null,status = 'failed',
    error_code = null,version = version + 1 where id = saved.id;
  return saved.id;
end $$;
revoke all on function public.delete_teacher_presentation(uuid,integer) from public, anon;
grant execute on function public.delete_teacher_presentation(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
