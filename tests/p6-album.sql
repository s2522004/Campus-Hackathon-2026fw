-- Disposable empty PostgreSQL only. This fixture simulates the storage tables, not the HTTP API.
\set ON_ERROR_STOP on
create schema auth;
create role anon;
create role authenticated;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage,auth to anon,authenticated;
grant select,insert,update,delete on storage.objects to anon,authenticated;
-- Other pre-existing policies should neither expose this bucket nor break for other buckets.
create policy broad on storage.objects for all to public using(true) with check(true);
\ir ../supabase/migrations/202612180007_private_album.sql
do $$begin
  if not exists(select from storage.buckets where id='growth-album' and not public and
    file_size_limit=2097152 and allowed_mime_types=array['application/json']) then raise exception 'bucket'; end if;
end$$;
set role authenticated;
set test.uid='11111111-1111-4111-8111-111111111111';
insert into storage.objects values('growth-album',auth.uid()||'/22222222-2222-4222-8222-222222222222.json');
insert into storage.objects values('another','unrelated');
do $$begin
  if (select count(*) from storage.objects)<>2 then raise exception 'read'; end if;
  update storage.objects set name='new' where bucket_id='growth-album';
  if found then raise exception 'mutable'; end if;
  update storage.objects set name='new' where bucket_id='another';
  if not found then raise exception 'other bucket'; end if;
  begin insert into storage.objects values('growth-album',auth.uid()||'/../x.json');
    raise exception 'traversal'; exception when insufficient_privilege then null; end;
end$$;
set test.uid='33333333-3333-4333-8333-333333333333';
do $$begin
  if exists(select from storage.objects where bucket_id='growth-album') then raise exception 'leak'; end if;
  delete from storage.objects where bucket_id='growth-album';
  if found then raise exception 'foreign delete'; end if;
  begin insert into storage.objects values('growth-album','11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333.json');
    raise exception 'foreign write'; exception when insufficient_privilege then null; end;
end$$;
set role anon;
reset test.uid;
do $$begin
  if exists(select from storage.objects where bucket_id='growth-album') then raise exception 'anon'; end if;
end$$;
set role authenticated;
set test.uid='11111111-1111-4111-8111-111111111111';
do $$begin
  delete from storage.objects where bucket_id='growth-album';
  if not found then raise exception 'owner delete'; end if;
end$$;
