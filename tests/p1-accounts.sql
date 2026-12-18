-- Disposable local PostgreSQL ONLY. Never run this test harness on Supabase.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key, email_confirmed_at timestamptz, raw_app_meta_data jsonb, is_anonymous bool default false, email text default 'test@example.invalid', created_at timestamptz default now(), raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
grant usage on schema auth to authenticated;
insert into auth.users(id,email_confirmed_at,raw_app_meta_data) values
('11111111-1111-1111-1111-111111111111',now(),'{"provider":"email"}'),
('22222222-2222-2222-2222-222222222222',now(),'{"provider":"google"}'),
('33333333-3333-3333-3333-333333333333',null,'{"provider":"email"}');
\if :{?legacy}
\ir ../supabase/schema.sql
insert into auth.users(id,email_confirmed_at,raw_app_meta_data) values
 ('55555555-5555-5555-5555-555555555555',now(),'{"provider":"google"}');
insert into public.profiles(id,display_name,total_exp,avatar_config)
 values ('55555555-5555-5555-5555-555555555555','Legacy',345,'{"hair":"blue"}');
insert into public.goals(user_id,title) values ('55555555-5555-5555-5555-555555555555','Original');
\endif
\ir ../supabase/migrations/202612170001_auth_foundation.sql
update auth.users set raw_user_meta_data='{"full_name":"Example","picture":"https://example.invalid/photo"}'
  where raw_app_meta_data->>'provider'='google';
-- Inject failure after the profile, growth, avatar, conditions and claim inserts.
alter table public.coin_transactions add constraint fail_test check (false);
set role authenticated;
set test.uid='11111111-1111-1111-1111-111111111111';
do $$begin
  begin perform public.initialize_account(); raise exception 'injection failed'; exception when check_violation then null; end;
end$$;
reset role;
do $$begin
  if exists(select from public.profiles where id=auth.uid()) or exists(select from public.reward_claims) or exists(select from public.user_growth)
    or exists(select from public.avatars) or exists(select from public.conditions) then raise exception 'incomplete rollback'; end if;
end$$;
alter table public.coin_transactions drop constraint fail_test;
set role anon;
do $$begin
  begin perform public.initialize_account(); raise exception 'anon allowed'; exception when insufficient_privilege then null; end;
end$$;
set role authenticated;
set test.uid='33333333-3333-3333-3333-333333333333';
do $$begin
  begin perform public.initialize_account(); raise exception 'unverified'; exception when insufficient_privilege then null; end;
end$$;
set test.uid='11111111-1111-1111-1111-111111111111';
do $$begin
  if public.initialize_account() then raise exception 'first login'; end if;
  if public.initialize_account() then raise exception 'incomplete login'; end if;
  if not exists (select from public.profiles where display_name='チャレンジャー' and google_picture_url is null)
    then raise exception 'fallback'; end if;
  perform public.complete_onboarding('A');
  if not public.initialize_account() then raise exception 'completed login'; end if;
  if exists(select from public.profiles where avatar_configured or partner_configured) then raise exception 'future steps'; end if;
end$$;
set test.uid='22222222-2222-2222-2222-222222222222';
select public.initialize_account();
do $$
declare t text; ok boolean;
begin
  foreach t in array array['profiles','avatars','user_growth','reward_claims','coin_transactions'] loop
    if has_table_privilege('anon','public.'||t,'select') or
       has_table_privilege('authenticated','public.'||t,'insert,update,delete') then raise exception 'grant %',t; end if;
    execute format('select count(*)=1 from public.%I',t) into strict ok;
    if not ok then raise exception 'RLS'; end if;
  end loop;
  if (select count(*) from public.conditions where score=100)<>6
    or exists(select from public.conditions where owner_id<>auth.uid())
    or not exists(select from public.profiles where display_name='Example' and google_picture_url='https://example.invalid/photo')
    or not exists(select from public.user_growth where level=1 and total_exp=0 and current_streak=0 and net_coin=100
      and completed_goal_count=0 and completed_task_count=0) then raise exception 'wrong initial values'; end if;
  begin update public.profiles set display_name='B' where id<>auth.uid(); raise exception 'other profile'; exception when insufficient_privilege then null; end;
  begin update public.conditions set score=0; raise exception 'condition change'; exception when insufficient_privilege then null; end;
  if exists(select from public.profiles where id<>auth.uid()) then raise exception 'wrong user'; end if;
  begin update public.user_growth set net_coin=999; raise exception 'direct write'; exception when insufficient_privilege then null; end;
end$$;
reset role;
do $$begin
  if (select count(*) from public.user_growth where net_coin=100 and state_version=1)<>2
    or (select count(*) from public.coin_transactions)<>2
    or (select sum(amount) from public.coin_transactions)<>200
    or (select count(*) from public.profiles where display_name='A')<>1 then raise exception 'signup mismatch'; end if;
end$$;

update public.user_growth set total_exp=450,level=3,net_coin=65 where owner_id='22222222-2222-2222-2222-222222222222';
set role authenticated;
select public.initialize_account();
do $$begin
 if not exists(select from public.user_growth where total_exp=450 and level=3 and net_coin=65)
   then raise exception 'login reset progress'; end if;
end$$;
reset role;

\if :{?legacy}
set role authenticated;
set test.uid='55555555-5555-5555-5555-555555555555';
select public.initialize_account();
select public.initialize_account();
do $$begin
  if not exists(select from public.profiles where display_name='Legacy' and total_exp=345
      and avatar_config->>'hair'='blue' and account_created_at is not null and not onboarding_completed)
    or (select count(*) from public.coin_transactions where amount=100)<>1
    or (select count(*) from public.conditions)<>6 then raise exception 'legacy migration failed'; end if;
end$$;
reset role;
do $$begin
  if not exists(select from public.goals where title='Original') then raise exception 'legacy goal lost'; end if;
end$$;
\endif
