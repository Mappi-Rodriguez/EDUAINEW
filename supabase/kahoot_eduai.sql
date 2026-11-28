-- Multijugador de EDUAI. Ejecutar después de crear public.profiles.
begin;

create table if not exists public.eduai_quiz_games (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id),
  pin text not null check (pin ~ '^[0-9]{6}$'),
  title text not null,
  questions jsonb not null,
  stage text not null default 'lobby' check (stage in ('lobby', 'question', 'result', 'podium', 'closed')),
  question_index integer not null default 0,
  deadline timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists eduai_quiz_active_pin on public.eduai_quiz_games(pin)
  where stage in ('lobby', 'question', 'result');

create table if not exists public.eduai_quiz_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.eduai_quiz_games(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  nickname text not null,
  score integer not null default 0,
  removed_at timestamptz,
  unique (game_id, user_id)
);
create unique index if not exists eduai_quiz_active_nickname
  on public.eduai_quiz_players(game_id, lower(nickname)) where removed_at is null;

create table if not exists public.eduai_quiz_answers (
  game_id uuid not null references public.eduai_quiz_games(id) on delete cascade,
  player_id uuid not null references public.eduai_quiz_players(id) on delete cascade,
  question_index integer not null,
  answer_index integer not null,
  points integer not null,
  primary key (game_id, player_id, question_index)
);

alter table public.eduai_quiz_games enable row level security;
alter table public.eduai_quiz_players enable row level security;
alter table public.eduai_quiz_answers enable row level security;
revoke all on public.eduai_quiz_games, public.eduai_quiz_players, public.eduai_quiz_answers from public, anon, authenticated;

create or replace function public.eduai_quiz_create(p_title text, p_questions jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q jsonb;
  o jsonb;
  v_id uuid;
  v_pin text;
  attempts integer := 0;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'student')) then
    raise exception 'Necesitas una cuenta escolar de EDUAI.' using errcode = '42501';
  end if;
  if p_title is null or length(trim(p_title)) not between 1 and 150
    or p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise exception 'El cuestionario no es válido.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 50 or octet_length(p_questions::text) > 200000 then
    raise exception 'El cuestionario debe tener entre 1 y 50 preguntas.' using errcode = '22023';
  end if;
  for q in select value from jsonb_array_elements(p_questions) loop
    if jsonb_typeof(q) <> 'object' or jsonb_typeof(q->'text') is distinct from 'string'
      or length(trim(q->>'text')) not between 1 and 500
      or jsonb_typeof(q->'options') is distinct from 'array'
      or jsonb_typeof(q->'correctIndex') is distinct from 'number'
      or jsonb_typeof(q->'timeLimit') is distinct from 'number'
      or jsonb_typeof(q->'points') is distinct from 'number' then
      raise exception 'Hay una pregunta incompleta.' using errcode = '22023';
    end if;
    if jsonb_array_length(q->'options') not between 2 and 4
      or (q->>'correctIndex') !~ '^[0-3]$'
      or (q->>'timeLimit') !~ '^[0-9]{1,3}$'
      or (q->>'points') !~ '^[0-9]{1,4}$' then
      raise exception 'Hay una pregunta con opciones, tiempo o puntos inválidos.' using errcode = '22023';
    end if;
    if (q->>'correctIndex')::integer >= jsonb_array_length(q->'options')
      or (q->>'timeLimit')::integer not between 5 and 300
      or (q->>'points')::integer > 5000 then
      raise exception 'Hay una pregunta con opciones, tiempo o puntos inválidos.' using errcode = '22023';
    end if;
    for o in select value from jsonb_array_elements(q->'options') loop
      if jsonb_typeof(o) <> 'string' or length(trim(o #>> '{}')) not between 1 and 250 then
        raise exception 'Hay una opción vacía o demasiado larga.' using errcode = '22023';
      end if;
    end loop;
  end loop;
  loop
    attempts := attempts + 1;
    if attempts > 20 then raise exception 'No se pudo asignar un PIN. Inténtalo de nuevo.'; end if;
    v_pin := lpad(floor(random() * 1000000)::integer::text, 6, '0');
    begin
      insert into public.eduai_quiz_games(host_id, pin, title, questions)
        values (auth.uid(), v_pin, trim(p_title), p_questions) returning id into v_id;
      exit;
    exception when unique_violation then
      null;
    end;
  end loop;
  return jsonb_build_object('id', v_id, 'pin', v_pin);
end $$;

create or replace function public.eduai_quiz_join(p_pin text, p_nickname text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  g public.eduai_quiz_games%rowtype;
  v_name text := trim(p_nickname);
  v_normal text;
  existing public.eduai_quiz_players%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'student')) then
    raise exception 'Necesitas una cuenta escolar de EDUAI.' using errcode = '42501';
  end if;
  if p_pin is null or regexp_replace(p_pin, '\s', '', 'g') !~ '^[0-9]{6}$'
    or v_name is null or length(v_name) not between 2 and 20
    or v_name !~ '^[[:alpha:][:digit:] .''_-]+$' then
    raise exception 'Escribe un nombre de 2 a 20 caracteres y un PIN válido.' using errcode = '22023';
  end if;
  v_normal := lower(translate(v_name, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
  if v_normal ~ '(^|[^a-z])(puta|puto|mierda|pendejo|pendeja|cabron|cabrona|fuck|shit|bitch|asshole)([^a-z]|$)' then
    raise exception 'Elige un nombre respetuoso para participar.' using errcode = '22023';
  end if;
  select * into g from public.eduai_quiz_games
    where pin = regexp_replace(p_pin, '\s', '', 'g') and stage = 'lobby'
      and created_at > now() - interval '24 hours' for update;
  if not found then raise exception 'No hay una sala abierta con ese PIN.' using errcode = '22023'; end if;
  if g.host_id = auth.uid() then raise exception 'El anfitrión no puede unirse como jugador.' using errcode = '22023'; end if;
  select * into existing from public.eduai_quiz_players where game_id = g.id and user_id = auth.uid();
  if found and existing.removed_at is not null then
    raise exception 'El anfitrión te retiró de esta partida.' using errcode = '42501';
  end if;
  if exists (select 1 from public.eduai_quiz_players where game_id = g.id and removed_at is null
    and lower(nickname) = lower(v_name) and user_id <> auth.uid()) then
    raise exception 'Ese nombre ya está en la sala. Elige otro.' using errcode = '22023';
  end if;
  if existing.id is null and (select count(*) from public.eduai_quiz_players where game_id = g.id and removed_at is null) >= 100 then
    raise exception 'La sala está llena.' using errcode = '22023';
  end if;
  insert into public.eduai_quiz_players(game_id, user_id, nickname) values(g.id, auth.uid(), v_name)
    on conflict (game_id, user_id) do update set nickname = excluded.nickname;
  return g.id;
end $$;

create or replace function public.eduai_quiz_state(p_game_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.eduai_quiz_games%rowtype;
  me public.eduai_quiz_players%rowtype;
  q jsonb;
  v_question jsonb := null;
  v_answer jsonb := null;
  v_counts jsonb := null;
  v_players jsonb;
  v_answered integer;
begin
  select * into g from public.eduai_quiz_games where id = p_game_id;
  if not found or auth.uid() is null then raise exception 'Partida no disponible.' using errcode = '42501'; end if;
  if g.host_id <> auth.uid() then
    select * into me from public.eduai_quiz_players where game_id = g.id and user_id = auth.uid();
    if not found then raise exception 'No participas en esta partida.' using errcode = '42501'; end if;
    if me.removed_at is not null then return jsonb_build_object('stage', 'removed'); end if;
  end if;
  if g.stage in ('question', 'result') then
    q := g.questions->g.question_index;
    v_question := jsonb_build_object('text', q->'text', 'options', q->'options');
    if g.stage = 'result' then v_question := v_question || jsonb_build_object('correctIndex', q->'correctIndex'); end if;
    if me.id is not null then
      select jsonb_build_object('points', case when g.stage = 'result' then a.points else null end)
        into v_answer from public.eduai_quiz_answers a
        where a.game_id = g.id and a.player_id = me.id and a.question_index = g.question_index;
    end if;
    if g.stage = 'result' then
      select jsonb_agg((select count(*) from public.eduai_quiz_answers a
        join public.eduai_quiz_players p on p.id = a.player_id and p.removed_at is null
        where a.game_id = g.id and a.question_index = g.question_index and a.answer_index = i) order by i)
        into v_counts from generate_series(0, jsonb_array_length(q->'options') - 1) i;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'score',
    p.score - case when g.stage = 'question' then coalesce((
      select a.points from public.eduai_quiz_answers a
      where a.game_id = g.id and a.player_id = p.id and a.question_index = g.question_index
    ), 0) else 0 end) order by case when g.stage = 'question' then 0 else p.score end desc, p.nickname), '[]'::jsonb) into v_players
    from public.eduai_quiz_players p where p.game_id = g.id and p.removed_at is null;
  select count(*) into v_answered from public.eduai_quiz_answers a
    join public.eduai_quiz_players p on p.id = a.player_id and p.removed_at is null
    where a.game_id = g.id and a.question_index = g.question_index;
  return jsonb_build_object('title', g.title, 'pin', g.pin, 'host', g.host_id = auth.uid(),
    'stage', g.stage, 'questionIndex', g.question_index, 'questionCount', jsonb_array_length(g.questions),
    'deadline', g.deadline, 'serverTime', clock_timestamp(), 'question', v_question,
    'answer', v_answer, 'counts', v_counts, 'players', v_players, 'answeredCount', v_answered);
end $$;

create or replace function public.eduai_quiz_advance(p_game_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare g public.eduai_quiz_games%rowtype; next_index integer;
begin
  select * into g from public.eduai_quiz_games where id = p_game_id for update;
  if not found or auth.uid() is null or g.host_id <> auth.uid() then
    raise exception 'Solo el anfitrión puede avanzar la partida.' using errcode = '42501';
  end if;
  if g.stage = 'lobby' or (g.stage = 'result' and g.question_index + 1 < jsonb_array_length(g.questions)) then
    next_index := case when g.stage = 'lobby' then 0 else g.question_index + 1 end;
    update public.eduai_quiz_games set stage = 'question', question_index = next_index,
      deadline = clock_timestamp() + make_interval(secs => (questions->next_index->>'timeLimit')::integer) where id = g.id;
  elsif g.stage = 'question' then
    update public.eduai_quiz_games set stage = 'result', deadline = null where id = g.id;
  elsif g.stage = 'result' then
    update public.eduai_quiz_games set stage = 'podium', deadline = null where id = g.id;
  else raise exception 'La partida ya terminó.' using errcode = '22023';
  end if;
end $$;

create or replace function public.eduai_quiz_answer(p_game_id uuid, p_index integer)
returns void language plpgsql security definer set search_path = '' as $$
declare g public.eduai_quiz_games%rowtype; p public.eduai_quiz_players%rowtype; points integer;
begin
  select * into g from public.eduai_quiz_games where id = p_game_id for update;
  if not found or auth.uid() is null then raise exception 'Partida no disponible.' using errcode = '42501'; end if;
  select * into p from public.eduai_quiz_players where game_id = g.id and user_id = auth.uid() and removed_at is null;
  if not found then raise exception 'No participas en esta partida.' using errcode = '42501'; end if;
  if g.stage <> 'question' or clock_timestamp() >= g.deadline or p_index is null
    or p_index < 0 or p_index >= jsonb_array_length(g.questions->g.question_index->'options') then
    raise exception 'La pregunta ya no acepta esa respuesta.' using errcode = '22023';
  end if;
  points := case when p_index = (g.questions->g.question_index->>'correctIndex')::integer
    then (g.questions->g.question_index->>'points')::integer else 0 end;
  insert into public.eduai_quiz_answers(game_id, player_id, question_index, answer_index, points)
    values(g.id, p.id, g.question_index, p_index, points)
    on conflict do nothing;
  if not found then raise exception 'Ya respondiste esta pregunta.' using errcode = '22023'; end if;
  update public.eduai_quiz_players set score = score + points where id = p.id;
end $$;

create or replace function public.eduai_quiz_remove(p_game_id uuid, p_player_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare g public.eduai_quiz_games%rowtype;
begin
  select * into g from public.eduai_quiz_games where id = p_game_id for update;
  if not found or auth.uid() is null or g.host_id <> auth.uid() then
    raise exception 'Solo el anfitrión puede retirar jugadores.' using errcode = '42501';
  end if;
  if g.stage <> 'lobby' then raise exception 'Solo puedes retirar jugadores en la sala de espera.' using errcode = '22023'; end if;
  update public.eduai_quiz_players set removed_at = now()
    where game_id = g.id and id = p_player_id and removed_at is null;
  if not found then raise exception 'El jugador ya no está en la sala.' using errcode = '22023'; end if;
end $$;

create or replace function public.eduai_quiz_close(p_game_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.eduai_quiz_games set stage = 'closed', deadline = null
    where id = p_game_id and host_id = auth.uid() and stage in ('lobby', 'question', 'result');
  if not found then raise exception 'No puedes cerrar esta partida.' using errcode = '42501'; end if;
end $$;

revoke all on function public.eduai_quiz_create(text, jsonb), public.eduai_quiz_join(text, text),
  public.eduai_quiz_state(uuid), public.eduai_quiz_advance(uuid), public.eduai_quiz_answer(uuid, integer),
  public.eduai_quiz_remove(uuid, uuid), public.eduai_quiz_close(uuid) from public, anon;
grant execute on function public.eduai_quiz_create(text, jsonb), public.eduai_quiz_join(text, text),
  public.eduai_quiz_state(uuid), public.eduai_quiz_advance(uuid), public.eduai_quiz_answer(uuid, integer),
  public.eduai_quiz_remove(uuid, uuid), public.eduai_quiz_close(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
