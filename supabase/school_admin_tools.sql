-- Herramientas del panel de administración: cursos, registros y comunicados.
-- Requiere schema.sql, courses_and_global_videos.sql y school_access.sql.

create or replace function public.admin_list_courses(p_search text default '')
returns table (
  id uuid,
  name text,
  description text,
  teacher_id uuid,
  teacher_name text,
  teacher_email text,
  class_grade text,
  class_section text,
  students bigint,
  assignments bigint,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar los cursos' using errcode = '42501';
  end if;
  if p_search is null or char_length(p_search) > 100 then
    raise exception 'Búsqueda inválida' using errcode = '22023';
  end if;
  return query
    select c.id, c.name, c.description, c.teacher_id,
      nullif(btrim(coalesce(t.first_name, '') || ' ' || coalesce(t.last_name, '')), ''),
      t.email, c.class_grade, c.class_section,
      (select count(*) from public.profiles s
        where s.role = 'student' and s.grade = c.class_grade and s.section = c.class_section),
      (select count(*) from public.assignments a where a.course_id = c.id),
      c.created_at
    from public.courses c
    left join public.profiles t on t.id = c.teacher_id
    where p_search = ''
       or c.name ilike '%' || p_search || '%'
       or coalesce(c.class_grade, '') ilike '%' || p_search || '%'
       or coalesce(c.class_section, '') ilike '%' || p_search || '%'
       or coalesce(t.first_name, '') ilike '%' || p_search || '%'
       or coalesce(t.last_name, '') ilike '%' || p_search || '%'
       or coalesce(t.email, '') ilike '%' || p_search || '%'
    order by c.created_at desc, c.id
    limit 200;
end;
$$;
revoke all on function public.admin_list_courses(text) from public, anon, authenticated;
grant execute on function public.admin_list_courses(text) to authenticated;

create or replace function public.admin_list_teachers()
returns table (id uuid, full_name text, email text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar los docentes' using errcode = '42501';
  end if;
  return query
    select p.id, nullif(btrim(p.first_name || ' ' || p.last_name), ''), p.email
    from public.profiles p
    where p.role = 'teacher'
    order by p.last_name, p.first_name, p.email
    limit 500;
end;
$$;
revoke all on function public.admin_list_teachers() from public, anon, authenticated;
grant execute on function public.admin_list_teachers() to authenticated;

create or replace function public.admin_save_course(
  p_course_id uuid, p_name text, p_description text,
  p_teacher_id uuid, p_grade text, p_section text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  saved_id uuid;
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede gestionar cursos' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100
    or char_length(coalesce(p_description, '')) > 2000 then
    raise exception 'Datos del curso inválidos' using errcode = '22023';
  end if;

  if p_course_id is null then
    if p_grade is null or char_length(btrim(p_grade)) not between 1 and 100
      or p_section is null or char_length(btrim(p_section)) not between 1 and 150 then
      raise exception 'Selecciona un grado y una sección' using errcode = '22023';
    end if;
    if not exists (select 1 from public.profiles where id = p_teacher_id and role = 'teacher') then
      raise exception 'Selecciona un docente válido' using errcode = '22023';
    end if;
    insert into public.courses (name, description, teacher_id, class_grade, class_section)
    values (btrim(p_name), btrim(coalesce(p_description, '')), p_teacher_id, p_grade, p_section)
    returning id into saved_id;
  else
    -- Docente y clase no se cambian aquí porque los contenidos de clase dependen de ellos.
    update public.courses
    set name = btrim(p_name), description = btrim(coalesce(p_description, '')), updated_at = now()
    where id = p_course_id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'No se encontró el curso' using errcode = 'P0002';
    end if;
  end if;
  return saved_id;
end;
$$;
revoke all on function public.admin_save_course(uuid, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_save_course(uuid, text, text, uuid, text, text) to authenticated;

create or replace function public.admin_delete_course(p_course_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede eliminar cursos' using errcode = '42501';
  end if;
  delete from public.courses where id = p_course_id;
  if not found then
    raise exception 'No se encontró el curso' using errcode = 'P0002';
  end if;
exception
  when foreign_key_violation then
    raise exception 'El curso tiene contenidos o carpetas de clase. Elimínalos antes de borrar el curso.' using errcode = '23503';
end;
$$;
revoke all on function public.admin_delete_course(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_course(uuid) to authenticated;

create or replace function public.admin_activity_daily(p_days integer default 7, p_timezone text default 'UTC')
returns table (day date, event_type text, total bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  since timestamptz;
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar los registros' using errcode = '42501';
  end if;
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Zona horaria inválida' using errcode = '22023';
  end if;
  if p_days is null or p_days not between 1 and 90 then
    raise exception 'Periodo inválido' using errcode = '22023';
  end if;
  since := (date_trunc('day', now() at time zone p_timezone) - make_interval(days => p_days - 1)) at time zone p_timezone;
  return query
    select (e.occurred_at at time zone p_timezone)::date, e.event_type, count(*)
    from (
      select 'user_registered'::text as event_type, p.created_at as occurred_at
      from public.profiles p where p.created_at >= since
      union all
      select 'course_created', c.created_at from public.courses c where c.created_at >= since
      union all
      select 'assignment_created', a.created_at from public.assignments a where a.created_at >= since
      union all
      select 'submission_sent', coalesce(s.submitted_at, s.created_at)
      from public.submissions s
      where s.status <> 'draft' and coalesce(s.submitted_at, s.created_at) >= since
    ) e
    group by 1, 2
    order by 1, 2;
end;
$$;
revoke all on function public.admin_activity_daily(integer, text) from public, anon, authenticated;
grant execute on function public.admin_activity_daily(integer, text) to authenticated;

create or replace function public.admin_activity_log(p_limit integer default 100)
returns table (
  event_id text,
  event_type text,
  title text,
  actor text,
  occurred_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_school_admin() then
    raise exception 'Solo la administración escolar puede consultar los registros' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'Límite inválido' using errcode = '22023';
  end if;
  return query
    select e.event_id, e.event_type, e.title, e.actor, e.occurred_at
    from (
      select 'user:' || p.id::text as event_id, 'user_registered'::text as event_type,
        coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), p.email) as title,
        p.email as actor, p.created_at as occurred_at
      from public.profiles p
      union all
      select 'course:' || c.id::text, 'course_created', c.name,
        coalesce(nullif(btrim(t.first_name || ' ' || t.last_name), ''), t.email), c.created_at
      from public.courses c left join public.profiles t on t.id = c.teacher_id
      union all
      select 'assignment:' || a.id::text, 'assignment_created', a.title,
        coalesce(nullif(btrim(t.first_name || ' ' || t.last_name), ''), t.email), a.created_at
      from public.assignments a left join public.profiles t on t.id = a.teacher_id
      union all
      select 'submission:' || s.id::text, 'submission_sent', a.title,
        coalesce(nullif(btrim(st.first_name || ' ' || st.last_name), ''), st.email),
        coalesce(s.submitted_at, s.created_at)
      from public.submissions s
      join public.assignments a on a.id = s.assignment_id
      left join public.profiles st on st.id = s.student_id
      where s.status <> 'draft'
    ) e
    order by e.occurred_at desc
    limit p_limit;
end;
$$;
revoke all on function public.admin_activity_log(integer) from public, anon, authenticated;
grant execute on function public.admin_activity_log(integer) to authenticated;

create table if not exists public.school_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  message text not null check (char_length(btrim(message)) between 1 and 3000),
  audience text not null default 'all' check (audience in ('all', 'student', 'teacher')),
  author_id uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists school_announcements_created_idx on public.school_announcements (created_at desc);
alter table public.school_announcements enable row level security;
revoke all on public.school_announcements from public, anon, authenticated;
grant select, insert, delete on public.school_announcements to authenticated;

drop policy if exists school_announcements_read on public.school_announcements;
create policy school_announcements_read on public.school_announcements for select to authenticated using (
  public.is_school_admin()
  or audience = 'all'
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text = audience)
);
drop policy if exists school_announcements_insert on public.school_announcements;
create policy school_announcements_insert on public.school_announcements for insert to authenticated
  with check (public.is_school_admin() and author_id = auth.uid());
drop policy if exists school_announcements_delete on public.school_announcements;
create policy school_announcements_delete on public.school_announcements for delete to authenticated
  using (public.is_school_admin());

notify pgrst, 'reload schema';
