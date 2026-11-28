update storage.buckets
set public = false
where id = 'eduai-documents';

drop policy if exists "document_read_conversation_participant" on storage.objects;

create policy "document_read_conversation_participant" on storage.objects
for select using (
  bucket_id = 'eduai-documents' and exists (
    select 1
    from public.documents d
    join public.direct_messages dm on dm.document_id = d.id
    join public.direct_participants dp on dp.conversation_id = dm.conversation_id
    where d.storage_path = storage.objects.name
      and dp.user_id = auth.uid()
  )
);

notify pgrst, 'reload schema';
