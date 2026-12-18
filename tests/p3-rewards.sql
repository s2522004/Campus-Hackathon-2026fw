-- Disposable PostgreSQL ONLY. Run after tests/p1-accounts.sql and supabase/account_state.sql.
\set ON_ERROR_STOP on
-- P1 deliberately writes a synthetic 450 EXP / 65 Coin balance for B. Restore the fixture.
update public.user_growth set total_exp=0,level=1,net_coin=100 where owner_id='22222222-2222-2222-2222-222222222222';
set test.uid='11111111-1111-1111-1111-111111111111';
insert into public.account_state(user_id,snapshot) values(auth.uid(),jsonb_build_object(
  'profile',jsonb_build_object('id',auth.uid(),'totalExp',190),'goals','[]'::jsonb,'milestones','[]'::jsonb,
  'taskLogs','[]'::jsonb,'expLogs','[]'::jsonb,
  'tasks',jsonb_build_array(
    jsonb_build_object('id','walk','kind','habit','title','Walk','userId',auth.uid(),'frequencyType','once',
      'isActive',true,'evaluation','{"minutes":15,"difficulty":3,"contribution":4}'::jsonb,'expReward',60),
    jsonb_build_object('id','old','kind','habit','title','Old','userId',auth.uid(),'frequencyType','daily',
      'isActive',true,'expReward',15))));
\ir ../supabase/migrations/202612180001_reward_ledger.sql
\ir p3-checks.sql
