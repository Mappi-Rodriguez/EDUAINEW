begin;

create table if not exists public.sound_class_playlists (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  class_grade text not null,
  class_section text not null,
  created_at timestamptz not null default now(),
  unique (teacher_id, class_grade, class_section)
);

create table if not exists public.sound_class_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.sound_class_playlists(id) on delete cascade,
  added_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  status text not null check (status in ('pending', 'approved')),
  created_at timestamptz not null default now()
);

create index if not exists sound_class_tracks_playlist_idx on public.sound_class_tracks (playlist_id, created_at);
alter table public.sound_class_playlists enable row level security;
alter table public.sound_class_tracks enable row level security;
revoke all on public.sound_class_playlists, public.sound_class_tracks from anon, authenticated;
grant select, insert, delete on public.sound_class_playlists to authenticated;
grant select, insert, delete on public.sound_class_tracks to authenticated;
grant update (status) on public.sound_class_tracks to authenticated;

drop policy if exists sound_playlists_read on public.sound_class_playlists;
create policy sound_playlists_read on public.sound_class_playlists for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and (
    (p.role = 'teacher' and p.id = teacher_id)
    or (p.role = 'student' and p.grade = class_grade and p.section = class_section)
  ))
);
drop policy if exists sound_playlists_insert on public.sound_class_playlists;
create policy sound_playlists_insert on public.sound_class_playlists for insert to authenticated with check (
  teacher_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);
drop policy if exists sound_playlists_delete on public.sound_class_playlists;
create policy sound_playlists_delete on public.sound_class_playlists for delete to authenticated using (
  teacher_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists sound_tracks_read on public.sound_class_tracks;
create policy sound_tracks_read on public.sound_class_tracks for select to authenticated using (
  exists (
    select 1 from public.sound_class_playlists l
    join public.profiles p on p.id = auth.uid()
    where l.id = playlist_id and (
      (p.role = 'teacher' and l.teacher_id = p.id)
      or (p.role = 'student' and p.grade = l.class_grade and p.section = l.class_section
        and (status = 'approved' or added_by = p.id))
    )
  )
);
drop policy if exists sound_tracks_insert on public.sound_class_tracks;
create policy sound_tracks_insert on public.sound_class_tracks for insert to authenticated with check (
  added_by = auth.uid() and exists (
    select 1 from public.sound_class_playlists l
    join public.profiles p on p.id = auth.uid()
    where l.id = playlist_id and (
      (p.role = 'teacher' and l.teacher_id = p.id and status = 'approved')
      or (p.role = 'student' and p.grade = l.class_grade and p.section = l.class_section and status = 'pending')
    )
  )
);
drop policy if exists sound_tracks_update on public.sound_class_tracks;
create policy sound_tracks_update on public.sound_class_tracks for update to authenticated using (
  exists (
    select 1 from public.sound_class_playlists l
    join public.profiles p on p.id = auth.uid()
    where l.id = playlist_id and l.teacher_id = p.id and p.role = 'teacher'
  )
) with check (
  exists (
    select 1 from public.sound_class_playlists l
    join public.profiles p on p.id = auth.uid()
    where l.id = playlist_id and l.teacher_id = p.id and p.role = 'teacher'
  )
);
drop policy if exists sound_tracks_delete on public.sound_class_tracks;
create policy sound_tracks_delete on public.sound_class_tracks for delete to authenticated using (
  exists (
    select 1 from public.sound_class_playlists l
    join public.profiles p on p.id = auth.uid()
    where l.id = playlist_id and (
      (p.role = 'teacher' and l.teacher_id = p.id)
      or (p.role = 'student' and p.id = added_by and status = 'pending'
        and p.grade = l.class_grade and p.section = l.class_section)
    )
  )
);

notify pgrst, 'reload schema';
commit;
