-- Ejecutar después de class_contents.sql.
begin;

drop policy if exists "youtube_class_videos_teacher_update" on public.youtube_class_videos;
create policy "youtube_class_videos_teacher_update" on public.youtube_class_videos
for update to authenticated
using (
  teacher_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
)
with check (
  teacher_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

drop policy if exists "youtube_class_videos_teacher_delete" on public.youtube_class_videos;
create policy "youtube_class_videos_teacher_delete" on public.youtube_class_videos
for delete to authenticated
using (
  teacher_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher')
);

grant update, delete on public.youtube_class_videos to authenticated;
notify pgrst, 'reload schema';
commit;
