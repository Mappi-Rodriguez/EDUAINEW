-- Configuración de la institución, IA y plataforma, y estadísticas por clase.
-- Requiere schema.sql, courses_and_global_videos.sql y school_access.sql. Se puede ejecutar varias veces.

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  school_name text not null default 'EDUAI' check (char_length(btrim(school_name)) between 1 and 120),
  school_logo_url text not null default '' check (school_logo_url = '' or (char_length(school_logo_url) <= 500 and school_logo_url ~* '^https://')),
  school_year text not null default '' check (char_length(school_year) <= 40),
  school_address text not null default '' check (char_length(school_address) <= 200),
  school_phone text not null default '' check (char_length(school_phone) <= 40),
  school_email text not null default '' check (char_length(school_email) <= 120),
  ai_students_enabled boolean not null default true,
  ai_teachers_enabled boolean not null default true,
  ai_extra_instructions text not null default '' check (char_length(ai_extra_instructions) <= 1500),
  default_language text not null default 'es' check (default_language in ('es', 'en')),
  notice_message text not null default '' check (char_length(notice_message) <= 300),
  notice_level text not null default 'info' check (notice_level in ('info', 'warning')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

drop policy if exists "platform_settings_read" on public.platform_settings;
create policy "platform_settings_read" on public.platform_settings
  for select to authenticated using (true);

drop policy if exists "platform_settings_admin_update" on public.platform_settings;
create policy "platform_settings_admin_update" on public.platform_settings
  for update to authenticated
  using (public.is_school_admin())
  with check (public.is_school_admin());

revoke all on table public.platform_settings from public, anon, authenticated;
grant select on table public.platform_settings to authenticated;
grant update (
  school_name, school_logo_url, school_year, school_address, school_phone, school_email,
  ai_students_enabled, ai_teachers_enabled, ai_extra_instructions,
  default_language, notice_message, notice_level
) on table public.platform_settings to authenticated;

create or replace function public.platform_settings_touch()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
revoke all on function public.platform_settings_touch() from public, anon, authenticated;

drop trigger if exists platform_settings_touch on public.platform_settings;
create trigger platform_settings_touch
  before update on public.platform_settings
  for each row execute function public.platform_settings_touch();

create or replace function public.admin_class_stats()
returns table (
  class_grade text,
  class_section text,
  students bigint,
  teachers bigint,
  courses bigint,
  assignments bigint,
  submitted bigint,
  graded bigint,
  late bigint,
  expected bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar las estadísticas' using errcode = '42501';
  end if;
  return query
    with clases as (
      select p.grade::text as g, p.section::text as s
      from public.profiles p
      where p.role = 'student' and p.grade is not null and p.section is not null
      union
      select c.class_grade::text, c.class_section::text
      from public.courses c
      where c.class_grade is not null and c.class_section is not null
    ),
    alumnos as (
      select p.grade::text as g, p.section::text as s, count(*) as n
      from public.profiles p
      where p.role = 'student'
      group by 1, 2
    ),
    cursos as (
      select c.class_grade::text as g, c.class_section::text as s,
        count(*) as n, count(distinct c.teacher_id) as d
      from public.courses c
      group by 1, 2
    ),
    tareas as (
      select c.class_grade::text as g, c.class_section::text as s, count(a.id) as n
      from public.courses c
      join public.assignments a on a.course_id = c.id
      group by 1, 2
    ),
    entregas as (
      select c.class_grade::text as g, c.class_section::text as s,
        count(*) filter (where su.status = 'submitted') as enviadas,
        count(*) filter (where su.status = 'graded') as calificadas,
        count(*) filter (where su.status = 'late') as tarde
      from public.courses c
      join public.assignments a on a.course_id = c.id
      join public.submissions su on su.assignment_id = a.id
      group by 1, 2
    )
    select k.g, k.s,
      coalesce(al.n, 0)::bigint,
      coalesce(cu.d, 0)::bigint,
      coalesce(cu.n, 0)::bigint,
      coalesce(ta.n, 0)::bigint,
      coalesce(e.enviadas, 0)::bigint,
      coalesce(e.calificadas, 0)::bigint,
      coalesce(e.tarde, 0)::bigint,
      (coalesce(ta.n, 0) * coalesce(al.n, 0))::bigint
    from clases k
    left join alumnos al on al.g = k.g and al.s = k.s
    left join cursos cu on cu.g = k.g and cu.s = k.s
    left join tareas ta on ta.g = k.g and ta.s = k.s
    left join entregas e on e.g = k.g and e.s = k.s
    order by k.g, k.s;
end;
$$;
revoke all on function public.admin_class_stats() from public, anon, authenticated;
grant execute on function public.admin_class_stats() to authenticated;

notify pgrst, 'reload schema';
