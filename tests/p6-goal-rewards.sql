-- Disposable PostgreSQL only, after p3-rewards.sql and migrations 002 through 006.
\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$
declare u uuid:=auth.uid(); s jsonb; g jsonb; v record; earned bigint; before_coin bigint; base bigint; n int;
begin
  for v in select * from (values ('XS',100,30),('S',300,100),('M',500,200),('L',1000,500),('XL',2000,1000)) v(sz,xp,coin)
  loop
    g:=jsonb_build_object('id',v.sz,'userId',u,'title','Test','status','active','rewardSize',v.sz);
    update public.account_state set revision=revision+1,snapshot=jsonb_set(jsonb_set(snapshot,'{goals}',jsonb_build_array(g)),
      '{tasks,0}',(snapshot#>'{tasks,0}')||jsonb_build_object('id','walk'||v.sz,'kind','goal','goalId',v.sz))
      where user_id=u returning revision into n;
    perform public.record_task_reward(jsonb_build_object('taskId','walk'||v.sz,'operationId','task'||v.sz,
      'day',(now() at time zone 'UTC')::date,'timeZone','UTC','key','once','revision',n,'action','complete'));
    select total_exp,net_coin into base,before_coin from public.user_growth where owner_id=u;
    update public.account_state set revision=revision+1,snapshot=jsonb_set(jsonb_set(snapshot,'{goals,0,status}','"completed"'),
      '{goals,0,rewardSize}','"XL"') where user_id=u returning snapshot into s;
    earned:=before_coin+v.coin+20*(select count(*) from generate_series(1,16) k where 200*k+25*k*(k-1)>base and 200*k+25*k*(k-1)<=base+v.xp);
    if s#>>'{goals,0,rewardSize}' is distinct from v.sz or (s#>>'{profile,totalExp}')::bigint<>base+v.xp
      or (s#>>'{streakState,netCoin}')::bigint<>earned or (select sum(amount) from public.coin_transactions)<>earned
      then raise exception 'wrong payout % % %',v.sz,earned,s#>>'{streakState,netCoin}'; end if;
    update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals,0,status}','"active"') where user_id=u;
    update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals,0,status}','"completed"')
      where user_id=u returning snapshot into s;
    if (s#>>'{profile,totalExp}')::bigint<>base+v.xp or
      (select count(*) from jsonb_array_elements(s->'expLogs') e where e->>'sourceType'='goal_complete' and e->>'sourceId'=v.sz)<>1
      then raise exception 'duplicate'; end if;
  end loop;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(jsonb_set(snapshot,'{goals}',
    jsonb_build_array(g||'{"id":"other","status":"active"}')),'{tasks,0,goalId}','"other"') where user_id=u;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals,0,status}','"completed"') where user_id=u;
  if (select count(*) from public.reward_claims where reward_type='goal_final')<>5 then raise exception 'reused log'; end if;
  begin update public.goal_reward_terms set size='XL'; raise exception 'direct write';
    exception when insufficient_privilege then null; end;
end$$;
rollback;
