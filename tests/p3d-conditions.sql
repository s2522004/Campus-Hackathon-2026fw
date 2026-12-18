-- Only in disposable PostgreSQL after tests/p3-rewards.sql, P3-C and P3-D.
\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare actor uuid:=auth.uid(); d date:=(now() at time zone 'Asia/Tokyo')::date;
  r jsonb; s jsonb; cmd jsonb:=jsonb_build_object('taskId','old','key',d,'day',d,'timeZone','Asia/Tokyo',
    'action','complete','revision',2,'operationId','clean');
begin
  insert into public.condition_days values(actor,'dimension','hygiene',d-2,0,1,1,60);
  update public.account_state set revision=2,snapshot=jsonb_set(snapshot,'{tasks,1,conditionTags}','["hygiene","hygiene"]')
    where user_id=actor returning snapshot into s;
  if s#>>'{conditionState,conditions,overall}' is distinct from '60' then raise exception 'baseline %',s; end if;
  r:=public.record_task_reward(cmd);
  if r#>>'{snapshot,conditionState,conditions,hygiene}' is distinct from '70' or
     r#>>'{snapshot,conditionState,conditions,roomCleanliness}' is distinct from '100' or
     r<>public.record_task_reward(cmd) then raise exception 'duplicate or unrelated'; end if;
  update public.account_state set revision=4,snapshot=jsonb_set(snapshot,'{tasks,1,conditionTags}','["roomCleanliness"]')
    where user_id=actor returning snapshot into s;
  if s#>>'{conditionState,conditions,overall}'<>'100' or not exists(select from public.conditions
    where owner_id=actor and scope_key='hygiene' and score=70) then raise exception 'freeze'; end if;
  r:=public.record_task_reward(cmd||jsonb_build_object('action','undo','revision',4,'operationId','reverse',
    'logId',r#>>'{snapshot,taskLogs,0,id}'));
  if not exists(select from public.conditions where owner_id=actor and scope_key='hygiene' and score=60)
    then raise exception 'undo'; end if;
  if r->>'netCoin'<>'100' or r#>>'{snapshot,profile,totalExp}'<>'190' then raise exception 'ledger'; end if;
end$$;
set local role authenticated;
do $$begin
  begin update public.condition_days set score=100; raise exception 'write exposed'; exception when insufficient_privilege then null; end;
end$$;
rollback;

begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare actor uuid:=auth.uid(); d date:='2026-12-14'; score_value int; s jsonb:='{
  "goals":[{"id":"g","status":"active"}],
  "tasks":[{"id":"a","isActive":true,"goalId":"g","frequencyType":"daily","conditionTags":["grooming"],
    "exceptions":[{"day":"2026-12-15","key":"2026-12-15","reason":"rest"}]},
    {"id":"b","isActive":true,"kind":"habit","frequencyType":"weekly","conditionTags":["vitality"]},
    {"id":"c","isActive":true,"kind":"habit","frequencyType":"once","dueDate":"2026-12-14","conditionTags":["roomCleanliness"]}],
  "taskLogs":[]}';
begin
  for i in 0..7 loop
    perform public.ge_condition_day(actor,s,d+i,true,'Asia/Tokyo',true);
  end loop;
  if (select count(*) from public.condition_days where owner_id=actor and entity='g')<>7 or
     (select count(*) from public.condition_days where owner_id=actor and entity='roomCleanliness')<>1 or
     (select count(*) from public.condition_days where owner_id=actor and entity='vitality')<>1 then raise exception 'closure'; end if;
  select score into strict score_value from public.condition_days where owner_id=actor and entity='grooming' and day=d+7;
  if score_value<>3 then raise exception 'adjustment %',score_value; end if;
  foreach s in array array[jsonb_set(s,'{goals,0,status}','"paused"'),jsonb_set(s,'{goals,0,status}','"completed"')] loop
    if exists(select from public.ge_condition_counts(s,d,true,'Asia/Tokyo') where entity in ('g','grooming'))
      then raise exception 'inactive goal'; end if;
  end loop;
end$$;
rollback;

-- Goal scores must not be counted twice in the average. Older tasks inherit defaults.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
do $$
declare actor uuid:=auth.uid(); d date:=(now() at time zone 'Asia/Tokyo')::date; s jsonb;
begin
  insert into public.condition_days values
    (actor,'dimension','goalEngagement',d-1,0,1,1,71),
    (actor,'dimension','roomCleanliness',d-1,0,1,1,80),
    (actor,'goal','g',d-1,0,1,1,35);
  update public.account_state set revision=revision+1,snapshot=jsonb_set(jsonb_set(jsonb_set(
    snapshot,'{goals}','[{"id":"g","status":"active"}]'),'{tasks,0,conditionTags}','["roomCleanliness"]'),
    '{tasks,1}',(snapshot#>'{tasks,1}')||'{"kind":"goal","goalId":"g"}') where user_id=actor returning snapshot into s;
  if s#>>'{conditionState,conditions,overall}' is distinct from '76' or
    s#>>'{conditionState,goalConditions,g}' is distinct from '35' then raise exception 'wrong average'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals,0,status}','"paused"')
    where user_id=actor returning snapshot into s;
  if s#>>'{conditionState,conditions,overall}' is distinct from '80' or
    s#>>'{conditionState,conditions,goalEngagement}' is distinct from '100' or
    s#>>'{conditionState,goalConditions,g}' is not null then raise exception 'paused goal'; end if;
  update public.account_state set revision=revision+1,snapshot=jsonb_set(snapshot,'{goals,0,status}','"active"')
    where user_id=actor returning snapshot into s;
  if s#>>'{conditionState,conditions,overall}' is distinct from '76' then raise exception 'resume'; end if;
end$$;
set local role authenticated;
set local test.uid='22222222-2222-2222-2222-222222222222';
do $$begin
  if exists(select from public.condition_days where owner_id<>auth.uid()) then raise exception 'isolation'; end if;
end$$;
rollback;
