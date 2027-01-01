-- Members can delete their own imported tests. The approval policy on storage.objects also applies.
create policy "Delete own study assets" on storage.objects for delete to authenticated
  using (bucket_id = 'private-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
