begin;

create table if not exists public.sound_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  youtube_id text not null,
  is_playlist boolean not null default false,
  category text not null check (category in ('focus', 'soft', 'relax')),
  created_at timestamptz not null default now(),
  constraint sound_favorites_resource_check check (
    (not is_playlist and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
    or (is_playlist and youtube_id ~ '^[A-Za-z0-9_-]{1,200}$')
  ),
  unique (user_id, youtube_id, is_playlist)
);

alter table public.sound_favorites enable row level security;
revoke all on public.sound_favorites from anon, authenticated;
grant select, insert, update, delete on public.sound_favorites to authenticated;

drop policy if exists sound_favorites_owner on public.sound_favorites;
create policy sound_favorites_owner on public.sound_favorites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
commit;
