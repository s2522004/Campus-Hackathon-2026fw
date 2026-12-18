\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$
declare cmd jsonb:=jsonb_build_object('taskId','walk','operationId','c1','day',(now() at time zone 'UTC')::date,
  'timeZone','UTC','revision',1,'action','complete','key','once'); result jsonb; undo jsonb;
begin
  if (select net_coin<>100 or total_exp<>190 or level<>1 from public.user_growth) then raise exception 'opening'; end if;
  begin update public.account_state set snapshot=jsonb_set(snapshot,'{profile,totalExp}','999'),revision=revision+1;
    raise exception 'forged balance'; exception when insufficient_privilege then null; end;
  begin update public.account_state set snapshot=jsonb_set(snapshot,'{tasks,1,expReward}','999'),revision=revision+1;
    raise exception 'forged legacy rate'; exception when insufficient_privilege then null; end;
  begin update public.account_state set snapshot=jsonb_set(snapshot,'{tasks,0,expReward}','500'),revision=revision+1;
    raise exception 'forged rate'; exception when insufficient_privilege then null; end;
  begin update public.exp_history set amount=999; raise exception 'forged entry'; exception when insufficient_privilege then null; end;
  result:=public.record_task_reward(cmd);
  if result->>'netCoin'<>'126' or result#>>'{snapshot,profile,totalExp}'<>'250'
    or result<>public.record_task_reward(cmd) then raise exception 'complete or replay'; end if;
  if (select level<>2 or net_coin<>126 from public.user_growth) then raise exception 'level'; end if;
  undo:=cmd||jsonb_build_object('action','undo','operationId','u1','revision',2,'logId',result#>>'{snapshot,taskLogs,0,id}');
  result:=public.record_task_reward(undo);
  if result->>'netCoin'<>'100' or result#>>'{snapshot,profile,totalExp}'<>'190' then raise exception 'undo'; end if;
  result:=public.record_task_reward(cmd||'{"revision":3,"operationId":"c2"}'::jsonb);
  if result->>'netCoin'<>'126' or (select count(*) from public.reward_claims where activation_seq=2)<>2 then raise exception 'recomplete'; end if;
  result:=public.record_task_reward(cmd||jsonb_build_object('revision',4,'operationId','c3','taskId','old','key',cmd->>'day'));
  if result->>'netCoin'<>'127' or result#>>'{snapshot,profile,totalExp}'<>'265' then raise exception 'legacy'; end if;
  if (select sum(amount) from public.exp_history)<>265 or (select sum(amount) from public.coin_transactions)<>127 then raise exception 'ledger'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{tasks,0,title}','"Edit"');
end$$;
set local test.uid='22222222-2222-2222-2222-222222222222';
do $$begin
  if exists(select from public.exp_history where owner_id<>auth.uid()) or exists(select from public.account_state) then raise exception 'RLS'; end if;
  begin perform public.ge_claim(auth.uid(),'task','x','legacy',10,1000,true,'x');
    raise exception 'claim exposed'; exception when insufficient_privilege then null; end;
end$$;
rollback;

-- Force a partial failure after claims, Coin and EXP entries. Nothing may survive.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
alter table public.user_growth add constraint fail_after_claim check (total_exp<200);
set local role authenticated;
do $$
declare cmd jsonb:=jsonb_build_object('taskId','walk','operationId','fail','day',(now() at time zone 'UTC')::date,
  'timeZone','UTC','revision',1,'action','complete','key','once');
begin
  begin perform public.record_task_reward(cmd); raise exception 'injection failed'; exception when check_violation then null; end;
  if (select count(*) from public.reward_claims)<>1 or (select count(*) from public.coin_transactions)<>1
    or (select count(*) from public.exp_history)<>1 or (select revision from public.account_state)<>1
    then raise exception 'partial write'; end if;
end$$;
rollback;

-- Spending before undo must not prevent correction. Future earnings offset the negative balance.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare cmd jsonb:=jsonb_build_object('taskId','walk','operationId','d1','day',(now() at time zone 'UTC')::date,
  'timeZone','UTC','revision',1,'action','complete','key','once'); result jsonb;
begin
  result:=public.record_task_reward(cmd);
  update public.user_growth set net_coin=3 where owner_id=auth.uid();
  insert into public.coin_transactions(owner_id,operation_key,amount) values(auth.uid(),'test-purchase',-123);
  result:=public.record_task_reward(cmd||jsonb_build_object('action','undo','operationId','d2','revision',2,'logId',result#>>'{snapshot,taskLogs,0,id}'));
  if result->>'netCoin'<>'-23' then raise exception 'debt'; end if;
  result:=public.record_task_reward(cmd||'{"revision":3,"operationId":"d3"}'::jsonb);
  if result->>'netCoin'<>'3' then raise exception 'offset'; end if;
end$$;
rollback;

begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare cmd jsonb:=jsonb_build_object('taskId','old','operationId','legacy-undo','day',(now() at time zone 'UTC')::date,
  'timeZone','UTC','revision',1,'action','undo','logId','imported','key',(now() at time zone 'UTC')::date); result jsonb;
begin
  update public.account_state set snapshot=jsonb_set(snapshot,'{taskLogs}',jsonb_build_array(jsonb_build_object(
    'taskId','old','id','imported','completedAt',now(),'timeZone','UTC','periodKey',cmd->>'key','expEarned',15))) where user_id=auth.uid();
  result:=public.record_task_reward(cmd);
  if result->>'netCoin'<>'100' then raise exception 'retroactive undo'; end if;
  result:=public.record_task_reward((cmd-'logId')||'{"action":"complete","revision":2,"operationId":"legacy-redo"}'::jsonb);
  if result->>'netCoin'<>'100' or result#>>'{snapshot,profile,totalExp}'<>'190' then raise exception 'retroactive redo'; end if;
end$$;
rollback;

-- New users can initialize and edit but cannot seed their own balance.
begin;
set local role authenticated;
set local test.uid='22222222-2222-2222-2222-222222222222';
do $$
declare initial jsonb:=jsonb_build_object('profile',jsonb_build_object('id',auth.uid(),'totalExp',0),
  'tasks','[]'::jsonb,'goals','[]'::jsonb,'milestones','[]'::jsonb,'taskLogs','[]'::jsonb,'expLogs','[]'::jsonb);
begin
  begin insert into public.account_state(user_id,snapshot) values(auth.uid(),jsonb_set(initial,'{profile,totalExp}','500'));
    raise exception 'forged opening'; exception when insufficient_privilege then null; end;
  insert into public.account_state(user_id,snapshot) values(auth.uid(),initial);
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{tasks}',jsonb_build_array(
    jsonb_build_object('userId',auth.uid(),'id','new','expReward',60,'evaluation','{"minutes":15,"difficulty":3,"contribution":4}'::jsonb)));
end$$;
rollback;

begin;
do $$
declare d date:='2026-12-18'; t jsonb:='{"isActive":true,"frequencyType":"daily","schedule":{"start":"2026-12-01","weekdays":[5],"labels":["朝","夜"]},"target":{"value":20,"operator":">=","unit":"分"}}';
begin
  if public.ge_slot(t,d::text||'#2',d,20)<>'夜' then raise exception 'label'; end if;
  begin perform public.ge_slot(t,d::text,d,19); raise exception 'accepted 19'; exception when raise_exception then
    if sqlerrm<>'TARGET_NOT_MET' then raise; end if; end;
  begin perform public.ge_slot(t,d::text||'#3',d,20); raise exception 'third slot'; exception when raise_exception then
    if sqlerrm<>'INVALID_SLOT' then raise; end if; end;
  if public.ge_level(199)<>1 or public.ge_level(200)<>2 or public.ge_level(450)<>3 or public.ge_level(9200)<>17
    or public.ge_level(92199)<>99 or public.ge_level(92200)<>100 then raise exception 'level boundary'; end if;
  if public.ge_task_exp('{"minutes":5,"difficulty":1,"contribution":1}')<>20 or
     public.ge_task_exp('{"minutes":120,"difficulty":5,"contribution":5}')<>100 then raise exception 'task exp'; end if;
end$$;
rollback;

-- RW-03: change the definition between earning 50 EXP and reversing it.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$
declare cmd jsonb:=jsonb_build_object('taskId','walk','operationId','edit1','day',(now() at time zone 'UTC')::date,
  'timeZone','UTC','revision',2,'action','complete','key','once'); result jsonb;
begin
  update public.account_state set revision=revision+1,snapshot=jsonb_set(
    jsonb_set(snapshot,'{tasks,0,evaluation,contribution}','3'),'{tasks,0,expReward}','50');
  result:=public.record_task_reward(cmd);
  if result->>'netCoin'<>'125' then raise exception '50 EXP'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(
    jsonb_set(snapshot,'{tasks,0,evaluation}','{"minutes":120,"difficulty":5,"contribution":5}'),'{tasks,0,expReward}','100');
  result:=public.record_task_reward(cmd||jsonb_build_object('action','undo','operationId','edit2','revision',4,'logId',result#>>'{snapshot,taskLogs,0,id}'));
  if result->>'netCoin'<>'100' or result#>>'{snapshot,profile,totalExp}'<>'190' then raise exception 'undo changed amount'; end if;
  result:=public.record_task_reward(cmd||'{"operationId":"edit3","revision":5}'::jsonb);
  if result->>'netCoin'<>'125' or result#>>'{snapshot,profile,totalExp}'<>'240' then raise exception 'redo changed amount'; end if;
end$$;
rollback;
