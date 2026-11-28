-- Cuestionarios personales de Edunix. Ejecutar después de kahoot_eduai.sql.
begin;

create table if not exists public.edunix_quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  title text not null check (length(trim(title)) between 1 and 150),
  category text not null check (length(category) between 1 and 100),
  questions jsonb not null check (
    jsonb_typeof(questions) = 'array'
    and jsonb_array_length(questions) between 1 and 50
    and octet_length(questions::text) <= 200000
  ),
  created_at timestamptz not null default now()
);

alter table public.edunix_quizzes enable row level security;
revoke all on public.edunix_quizzes from public, anon, authenticated;
grant select, insert, update, delete on public.edunix_quizzes to authenticated;

drop policy if exists edunix_quizzes_select on public.edunix_quizzes;
create policy edunix_quizzes_select on public.edunix_quizzes for select to authenticated
  using (owner_id = auth.uid());
drop policy if exists edunix_quizzes_insert on public.edunix_quizzes;
create policy edunix_quizzes_insert on public.edunix_quizzes for insert to authenticated
  with check (owner_id = auth.uid() and exists (
    select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'student')
  ));
drop policy if exists edunix_quizzes_update on public.edunix_quizzes;
create policy edunix_quizzes_update on public.edunix_quizzes for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and exists (
    select 1 from public.profiles where id = auth.uid() and role in ('teacher', 'student')
  ));
drop policy if exists edunix_quizzes_delete on public.edunix_quizzes;
create policy edunix_quizzes_delete on public.edunix_quizzes for delete to authenticated
  using (owner_id = auth.uid());
notify pgrst, 'reload schema';
commit;
