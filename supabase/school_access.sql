-- Registra administradores verificados desde el SQL Editor después de ejecutar este script.
-- No convierte automáticamente a los perfiles con role='admin' en administradores confiables.
create table if not exists public.school_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.school_admins enable row level security;
revoke all on public.school_admins from public, anon, authenticated;

create or replace function public.is_school_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.school_admins a
    join public.profiles p on p.id = a.user_id
    where a.user_id = auth.uid() and p.role = 'admin'
  )
$$;
revoke all on function public.is_school_admin() from public, anon, authenticated;
grant execute on function public.is_school_admin() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuevo_rol text := coalesce(
    new.raw_user_meta_data->>'role',
    'student'
  );
begin
  if nuevo_rol not in ('student', 'teacher') then
    nuevo_rol := 'student';
  end if;

  insert into public.profiles (
    id,
    email,
    first_name,
    last_name,
    role,
    grade,
    section
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    nuevo_rol::public.app_role,
    nullif(new.raw_user_meta_data->>'grade', ''),
    nullif(new.raw_user_meta_data->>'section', '')
  )
  on conflict (id) do update set
    email = excluded.email,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    role = excluded.role,
    grade = excluded.grade,
    section = excluded.section;

  return new;
end;
$$;
create or replace function public.protect_school_assignments()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.id = auth.uid() and public.is_school_admin() and new.role <> 'admin' then
    raise exception 'No puedes quitarte tu propia administración' using errcode = '42501';
  end if;
  if (new.role is distinct from old.role
      or new.grade is distinct from old.grade
      or new.section is distinct from old.section)
    and not public.is_school_admin()
    and coalesce(auth.role(), '') <> 'service_role'
    and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Solo la administración escolar puede modificar el rol y la clase' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists protect_school_assignments on public.profiles;
create trigger protect_school_assignments before update on public.profiles
for each row execute function public.protect_school_assignments();

create or replace function public.revoke_former_school_admin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and new.role <> 'admin' then
    delete from public.school_admins where user_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists revoke_former_school_admin on public.profiles;
create trigger revoke_former_school_admin after update of role on public.profiles
for each row execute function public.revoke_former_school_admin();

create or replace function public.list_school_accounts(p_search text default '')
returns table (id uuid, email text, first_name text, last_name text, role public.app_role, grade text, section text)
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar las cuentas' using errcode = '42501';
  end if;
  if p_search is null or char_length(p_search) > 100 then
    raise exception 'Búsqueda inválida' using errcode = '22023';
  end if;
  return query
    select p.id, p.email, p.first_name, p.last_name, p.role, p.grade, p.section
    from public.profiles p
    where p.email ilike '%' || p_search || '%'
       or p.first_name ilike '%' || p_search || '%'
       or p.last_name ilike '%' || p_search || '%'
    order by p.last_name, p.first_name, p.id
    limit 100;
end;
$$;
revoke all on function public.list_school_accounts(text) from public, anon, authenticated;
grant execute on function public.list_school_accounts(text) to authenticated;

create or replace function public.assign_school_account(
  p_user_id uuid, p_role text, p_grade text, p_section text
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede asignar cuentas' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('student', 'teacher', 'admin')
    or (p_role = 'student' and (nullif(btrim(p_grade), '') is null or nullif(btrim(p_section), '') is null))
    or (p_role <> 'student' and (p_grade is not null or p_section is not null))
    or char_length(coalesce(p_grade, '')) > 50 or char_length(coalesce(p_section, '')) > 200 then
    raise exception 'Rol o clase inválidos' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'No puedes quitarte tu propia administración' using errcode = '42501';
  end if;

  update public.profiles
  set role = p_role::public.app_role, grade = p_grade, section = p_section
  where id = p_user_id;
  if not found then
    raise exception 'No se encontró la cuenta' using errcode = 'P0002';
  end if;
  if p_role = 'admin' then
    insert into public.school_admins(user_id) values (p_user_id)
    on conflict (user_id) do nothing;
  else
    delete from public.school_admins where user_id = p_user_id;
  end if;
end;
$$;
revoke all on function public.assign_school_account(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.assign_school_account(uuid, text, text, text) to authenticated;

create or replace function public.school_admin_dashboard_stats()
returns table (
  total_users bigint,
  students bigint,
  teachers bigint,
  admins bigint,
  courses bigint,
  assignments bigint,
  submissions bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar las estadísticas' using errcode = '42501';
  end if;
  return query
    select
      (select count(*) from public.profiles),
      (select count(*) from public.profiles where role = 'student'),
      (select count(*) from public.profiles where role = 'teacher'),
      (select count(*) from public.profiles where role = 'admin'),
      (select count(*) from public.courses),
      (select count(*) from public.assignments),
      (select count(*) from public.submissions);
end;
$$;
revoke all on function public.school_admin_dashboard_stats() from public, anon, authenticated;
grant execute on function public.school_admin_dashboard_stats() to authenticated;
