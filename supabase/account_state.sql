-- Run on a new Supabase project. Independent of the earlier schema.sql draft.
begin;
create table public.account_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  snapshot jsonb not null check (
    (snapshot #>> '{profile,id}' = user_id::text
      and jsonb_typeof(snapshot->'goals') = 'array'
      and jsonb_typeof(snapshot->'tasks') = 'array'
      and jsonb_typeof(snapshot->'milestones') = 'array'
      and jsonb_typeof(snapshot->'taskLogs') = 'array'
      and jsonb_typeof(snapshot->'expLogs') = 'array') is true
  )
);
alter table public.account_state enable row level security;
revoke all on public.account_state from public, anon, authenticated;
grant select, insert, update(snapshot, revision) on public.account_state to authenticated;
create policy own_state on public.account_state for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
