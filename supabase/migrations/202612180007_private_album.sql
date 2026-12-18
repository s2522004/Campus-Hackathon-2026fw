-- P6-C. Supabase Storage must already be installed. Apply once in SQL Editor.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('growth-album','growth-album',false,2097152,array['application/json']);

-- A single immutable file holds both the raster and its capture-time metadata.
-- Scope even pre-existing broad storage policies to the caller's own folder.
create policy ge_album_isolation on storage.objects as restrictive for all
  to public using (bucket_id <> 'growth-album' or
    ((select auth.uid()) is not null and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[.]json$')))
  with check (bucket_id <> 'growth-album' or
    ((select auth.uid()) is not null and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[.]json$')));
create policy ge_album_immutable on storage.objects as restrictive for update to public
  using (bucket_id <> 'growth-album') with check (bucket_id <> 'growth-album');
create policy ge_album_read on storage.objects for select to authenticated
  using (bucket_id='growth-album' and split_part(name,'/',1)=(select auth.uid())::text);
create policy ge_album_add on storage.objects for insert to authenticated
  with check (bucket_id='growth-album' and split_part(name,'/',1)=(select auth.uid())::text);
create policy ge_album_remove on storage.objects for delete to authenticated
  using (bucket_id='growth-album' and split_part(name,'/',1)=(select auth.uid())::text);
commit;
