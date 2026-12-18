-- Disposable local DB only, after tests/p3-rewards.sql and P3-C migration.
\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$
declare d date:=(now() at time zone 'Asia/Tokyo')::date;
  cmd jsonb:=jsonb_build_object('taskId','old','operationId','day1','day',d,'timeZone','Asia/Tokyo',
    'revision',1,'action','complete','key',d);
  r jsonb; undo jsonb; s jsonb;
begin
  r:=public.record_task_reward(cmd);
  if r->>'netCoin'<>'131' or r#>>'{snapshot,profile,totalExp}'<>'235' or
    r#>>'{snapshot,streakState,required}'<>'1' or r<>public.record_task_reward(cmd)
    then raise exception 'daily %',r; end if;
  undo:=cmd||jsonb_build_object('revision',2,'action','undo','logId',r#>>'{snapshot,taskLogs,0,id}','operationId','reversal');
  r:=public.record_task_reward(undo);
  if r->>'netCoin'<>'100' or r#>>'{snapshot,profile,totalExp}'<>'190' then raise exception 'undo %',r; end if;
  r:=public.record_task_reward(cmd||'{"operationId":"redo","revision":3}'::jsonb);
  if r->>'netCoin'<>'131' then raise exception 'redo'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{tasks,0,dueDate}',to_jsonb(d)) returning snapshot into s;
  if s#>>'{profile,totalExp}'<>'205' or s#>>'{streakState,netCoin}'<>'121' then raise exception 'added plan'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{tasks,0,exceptions}',
    jsonb_build_array(jsonb_build_object('day',d,'key','once','reason','rest'))) returning snapshot into s;
  if s#>>'{profile,totalExp}'<>'235' then raise exception 'rest'; end if;
  if (select sum(amount) from public.exp_history)<>235 or (select sum(amount) from public.coin_transactions)<>131
    then raise exception 'ledger mismatch'; end if;
  begin perform public.ge_record_base(cmd); raise exception 'base exposed'; exception when insufficient_privilege then null; end;
end$$;
rollback;

-- Day 3 across task, goal and user scopes, followed by a missed day and another run.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare d date:=(now() at time zone 'Asia/Tokyo')::date; r jsonb;
  cmd jsonb:=jsonb_build_object('taskId','old','operationId','third','day',d,'timeZone','Asia/Tokyo',
    'revision',2,'action','complete','key',d);
begin
  update public.account_state set snapshot=jsonb_set(jsonb_set(snapshot,'{goals}','[{"id":"g","status":"active"}]'),
    '{tasks,1}',(snapshot#>'{tasks,1}')||'{"kind":"goal","goalId":"g"}'),revision=2 where user_id=auth.uid();
  insert into public.streak_periods
    select auth.uid(),scope,id,'day',d-n,1,1 from (values('user','all'),('task','old'),('goal','g')) a(scope,id)
    cross join unnest(array[2,4]) n;
  r:=public.record_task_reward(cmd);
  if r->>'netCoin'<>'137' or r#>>'{snapshot,profile,totalExp}'<>'295'
     or (select current_streak from public.user_growth where owner_id=auth.uid())<>3
     then raise exception 'three scopes %',r; end if;
  insert into public.streak_periods select auth.uid(),'user','all','day',d+n,1,(n<>1)::int from generate_series(1,4)n;
  if not exists(select from public.ge_streaks(auth.uid(),d+4) where scope='user' and best=3 and current_count=3)
    then raise exception 'restart'; end if;
end$$;
rollback;

begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare d date:=(now() at time zone 'Asia/Tokyo')::date; r jsonb; xp bigint; coins bigint;
  cmd jsonb:=jsonb_build_object('taskId','old','operationId','hundred','day',d,'timeZone','Asia/Tokyo',
    'revision',1,'action','complete','key',d);
begin
  insert into public.streak_periods select auth.uid(),'user','all','day',d-n,1,1 from generate_series(1,99)n;
  r:=public.record_task_reward(cmd);
  xp:=(r#>>'{snapshot,profile,totalExp}')::bigint; coins:=(r->>'netCoin')::bigint;
  if not exists(select from jsonb_array_elements(r#>'{snapshot,expLogs}') x where x->>'hundredDays'='true') then raise exception '100 event'; end if;
  if xp<>2375 or r<>public.record_task_reward(cmd) then raise exception 'day 100 %',xp; end if;
  r:=public.record_task_reward(cmd||jsonb_build_object('operationId','undo100','revision',2,'action','undo','logId',r#>>'{snapshot,taskLogs,0,id}'));
  if (r#>>'{snapshot,profile,totalExp}')::bigint<>xp-1045 then raise exception 'undo 100'; end if;
  r:=public.record_task_reward(cmd||'{"operationId":"redo100","revision":3}'::jsonb);
  if (select count(*) from jsonb_array_elements(r#>'{snapshot,expLogs}') x where x->>'hundredDays'='true')<>1 then raise exception 'duplicate event'; end if;
  if (r#>>'{snapshot,profile,totalExp}')::bigint<>xp or (r->>'netCoin')::bigint<>coins
    or (select count(*) from public.reward_claims where reward_type='streak' and owner_id=auth.uid())<>6 then raise exception 'redo 100'; end if;
end$$;
rollback;

-- Real calendar slots: non-scheduled days, weekly quota, missed/zero days.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare s jsonb; actor uuid:=auth.uid(); d date:='2026-12-14'; i int;
begin
  s:=jsonb_build_object('tasks','[{"id":"mwf","kind":"habit","frequencyType":"daily","isActive":true,
    "schedule":{"start":"2026-12-14","weekdays":[1,3,5]}},
    {"id":"weekly","kind":"habit","frequencyType":"weekly","isActive":true,"schedule":{"start":"2026-12-14","weeklyCount":2}}]'::jsonb,
    'taskLogs','[]'::jsonb);
  for i in 0..6 loop
    if i in (0,2,4) then
      s:=jsonb_set(s,'{taskLogs}',(s->'taskLogs')||jsonb_build_array(jsonb_build_object('taskId','mwf','periodKey',d+i,
        'completedAt',(d+i+time '12:00') at time zone 'Asia/Tokyo')));
    end if;
    perform public.ge_collect_day(actor,s,d+i,'Asia/Tokyo');
  end loop;
  if not exists(select from public.ge_streaks(actor,d+6) where scope='task' and entity='mwf' and current_count=3)
    or (select count(*) from public.streak_periods where owner_id=actor and scope='daily')<>3
    or not exists(select from public.streak_periods where owner_id=actor and entity='weekly' and unit='week' and required=2 and done=0)
    then raise exception 'calendar'; end if;
  perform public.ge_collect_day(actor,s,d+7,'Asia/Tokyo');
  if not exists(select from public.ge_streaks(actor,d+8) where scope='user' and current_count=0 and best=3)
    then raise exception 'missed day'; end if;
end$$;
rollback;

begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare s jsonb:='{"tasks":[{"id":"w","kind":"habit","frequencyType":"weekly","isActive":true,
  "schedule":{"start":"2026-12-14","end":"2026-12-15","weeklyCount":1}}],
  "taskLogs":[{"taskId":"w","periodKey":"2026-W51","completedAt":"2026-12-15T00:00:00Z"}]}';
begin
  perform public.ge_collect_day(auth.uid(),s,'2026-12-15','Asia/Tokyo');
  perform public.ge_collect_day(auth.uid(),s,'2026-12-17','Asia/Tokyo');
  if not exists(select from public.ge_streaks(auth.uid(),'2026-12-17') where entity='w' and unit='week' and current_count=1)
    or exists(select from public.streak_periods where owner_id=auth.uid() and scope='daily') then raise exception 'short week'; end if;
end$$;
rollback;
