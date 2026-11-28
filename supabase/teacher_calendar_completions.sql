-- Ejecutar después de schema.sql. No modifica entregas ni calificaciones.
begin;

create table if not exists public.teacher_calendar_completions (
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (teacher_id, assignment_id)
);
alter table public.teacher_calendar_completions enable row level security;
revoke all on public.teacher_calendar_completions from public, anon, authenticated;
grant select on public.teacher_calendar_completions to authenticated;
grant all on public.teacher_calendar_completions to service_role;
drop policy if exists teacher_calendar_completions_read on public.teacher_calendar_completions;
create policy teacher_calendar_completions_read on public.teacher_calendar_completions
  for select to authenticated using (
    teacher_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher')
    and exists (select 1 from public.assignments where id = assignment_id and teacher_id = auth.uid())
  );

create or replace function public.set_teacher_activity_completed(p_assignment_id uuid,p_completed boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'teacher'
  ) then
    raise exception 'Solo docentes' using errcode = '42501';
  end if;
  if p_completed is null then raise exception 'Estado inválido' using errcode = '22023'; end if;
  perform 1 from public.assignments where id = p_assignment_id and teacher_id = auth.uid() for update;
  if not found then raise exception 'Sin acceso a la actividad' using errcode = '42501'; end if;
  if p_completed then
    insert into public.teacher_calendar_completions(teacher_id,assignment_id)
      values (auth.uid(),p_assignment_id) on conflict (teacher_id,assignment_id) do nothing;
  else
    delete from public.teacher_calendar_completions where teacher_id = auth.uid() and assignment_id = p_assignment_id;
  end if;
  return p_completed;
end $$;
revoke all on function public.set_teacher_activity_completed(uuid,boolean) from public, anon;
grant execute on function public.set_teacher_activity_completed(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
