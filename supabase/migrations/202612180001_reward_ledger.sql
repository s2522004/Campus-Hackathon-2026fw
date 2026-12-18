-- P3-B. Apply once after account_state.sql and P1. No retroactive Coin.
begin;
lock table public.account_state, public.user_growth in share row exclusive mode;

create function public.ge_level(x bigint) returns integer
language sql immutable strict set search_path = '' as $$
  select 1 + count(*)::int from generate_series(1,99) as n
  where x >= case when n<=16 then 200*n+25*n*(n-1) else 9200+1000*(n-16) end
$$;

create function public.ge_task_exp(e jsonb) returns integer
language plpgsql immutable strict set search_path = '' as $$
declare m numeric := (e->>'minutes')::numeric;
  d numeric := (e->>'difficulty')::numeric; c numeric := (e->>'contribution')::numeric;
  t integer;
begin
  if (jsonb_typeof(e->'minutes')='number' and jsonb_typeof(e->'difficulty')='number'
      and jsonb_typeof(e->'contribution')='number' and m between 0 and 9007199254740991
      and d between 1 and 5 and c between 1 and 5 and trunc(m)=m and trunc(d)=d and trunc(c)=c) is not true
    then raise exception 'INVALID_EVALUATION'; end if;
  t := case when m<5 then 0 when m<15 then 5 when m<30 then 10 when m<60 then 15 when m<90 then 20 when m<120 then 25 else 30 end;
  return 10*floor((20+2*t+15*(d+c-2)+10)/20)::integer;
end$$;

alter table public.user_growth add column imported_level int not null default 1 check (imported_level between 1 and 100);
-- Preserve integer legacy EXP without relaxing the standard 10-point rule.
alter table public.reward_claims add column legacy_exp integer check (legacy_exp is null or (legacy_exp between 0 and 500 and reward_type='task'));
create table public.exp_history (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  operation_key text not null,
  source_key text not null,
  reward_claim_id uuid,
  amount bigint not null,
  rule_version text not null,
  occurred_at timestamptz not null default now(),
  primary key(owner_id,operation_key),
  foreign key(owner_id,reward_claim_id) references public.reward_claims(owner_id,id)
);
create index exp_history_claim on public.exp_history(owner_id,reward_claim_id);
create index exp_history_time on public.exp_history(owner_id,occurred_at desc);
alter table public.exp_history enable row level security;
revoke all on public.exp_history from public,authenticated,anon;
grant select on public.exp_history to authenticated;
create policy self_read on public.exp_history for select to authenticated using(owner_id=(select auth.uid()));

do $$begin
  if exists(select from public.user_growth g where g.total_exp<>0 or g.level<>1 or
      g.net_coin<>(select coalesce(sum(amount),0) from public.coin_transactions c where c.owner_id=g.owner_id))
    then raise exception 'Review existing growth or Coin imbalance before P3-B'; end if;
  if exists(select from public.account_state a left join public.user_growth g on g.owner_id=a.user_id
      where g.owner_id is null or g.total_exp<>0 or
        (a.snapshot#>>'{profile,totalExp}') is null or (a.snapshot#>>'{profile,totalExp}') !~ '^[0-9]{1,15}$')
  then raise exception 'Review unmatched accounts or preexisting growth before P3-B'; end if;
end$$;
update public.user_growth g set total_exp=(a.snapshot#>>'{profile,totalExp}')::bigint,
  level=public.ge_level((a.snapshot#>>'{profile,totalExp}')::bigint),
  imported_level=public.ge_level((a.snapshot#>>'{profile,totalExp}')::bigint),
  completed_task_count=jsonb_array_length(a.snapshot->'taskLogs'), state_version=state_version+1
from public.account_state a where g.owner_id=a.user_id;
insert into public.exp_history(owner_id,operation_key,source_key,amount,rule_version)
select owner_id,'opening','opening',total_exp,'opening-v1' from public.user_growth where total_exp>0;

-- Ordinary edits remain available, but cannot write balances, completion records or legacy rates.
create function public.ge_guard_snapshot() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare prior jsonb; t jsonb; old_task jsonb;
begin
  if current_user = pg_get_userbyid((select proowner from pg_proc where oid='public.record_task_reward(jsonb)'::regprocedure)) then return new; end if;
  prior := case when tg_op='INSERT' then '{"profile":{"totalExp":0},"taskLogs":[],"expLogs":[],"tasks":[]}'::jsonb else old.snapshot end;
  if new.revision <> (case when tg_op='INSERT' then 1 else old.revision+1 end)
    or new.snapshot#>'{profile,totalExp}' is distinct from prior#>'{profile,totalExp}'
    or new.snapshot->'taskLogs' is distinct from prior->'taskLogs'
    or new.snapshot->'expLogs' is distinct from prior->'expLogs'
    then raise insufficient_privilege; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(new.snapshot->'tasks') x)
      <>jsonb_array_length(new.snapshot->'tasks') then raise exception 'INVALID_TASK_IDS'; end if;
  for t in select * from jsonb_array_elements(new.snapshot->'tasks') loop
    if (t->>'userId') is distinct from new.user_id::text then raise insufficient_privilege; end if;
    if t ? 'evaluation' then
      if t->'expReward' is distinct from to_jsonb(public.ge_task_exp(t->'evaluation')) then raise insufficient_privilege; end if;
    else
      select x into old_task from jsonb_array_elements(prior->'tasks') x where x->>'id'=t->>'id';
      if old_task is null or old_task ? 'evaluation' or old_task->'expReward' is distinct from t->'expReward'
        then raise insufficient_privilege; end if;
    end if;
  end loop;
  return new;
end$$;
create trigger guard_account_rewards before insert or update on public.account_state
  for each row execute function public.ge_guard_snapshot();

-- Return a valid label or reject an unavailable occurrence. Server clock decides the day.
create function public.ge_slot(t jsonb, k text, day_date date, actual numeric) returns text
language plpgsql stable set search_path = '' as $$
declare r jsonb := t->'schedule'; f text := t->>'frequencyType'; target jsonb := t->'target';
  base text; slots int:=1; idx int; threshold numeric;
begin
  if (t->'isActive'='true'::jsonb and not t ? 'deletedAt') is not true
    or exists(select from jsonb_array_elements(t->'exceptions') x where x->>'day'=day_date::text and x->>'key'=k)
    then raise exception 'INACTIVE_TASK'; end if;
  if f in ('once','deadline') then base:='once';
  elsif f in ('daily','weekly') then
    base:=case when f='weekly' then to_char(day_date,'IYYY-"W"IW') else day_date::text end;
    if r is not null then
      if (r->>'start') is null or day_date<(r->>'start')::date or day_date>(r->>'end')::date
        or (r ? 'weekdays' and not (r->'weekdays' @> jsonb_build_array(extract(dow from day_date)::int)))
        or (r->>'monthDay')::int<>extract(day from day_date)
        or (day_date-(r->>'start')::date) % (r->>'interval')::int <> 0 then raise exception 'OUTSIDE_SCHEDULE'; end if;
      slots:=coalesce(case when f='weekly' then (r->>'weeklyCount')::int else jsonb_array_length(r->'labels') end,1);
    end if;
  else raise exception 'INVALID_FREQUENCY'; end if;
  if slots not between 1 and 24 then raise exception 'INVALID_COUNT'; end if;
  select i into idx from generate_series(1,slots) i where k=base||case when i=1 then '' else '#'||i end;
  if idx is null then raise exception 'INVALID_SLOT'; end if;
  if target is not null then
    threshold:=(target->>'value')::numeric;
    if (abs(actual)<=9007199254740991 and abs(threshold)<=9007199254740991 and length(btrim(target->>'unit'))>0 and
        case target->>'operator' when '>=' then actual>=threshold when '<=' then actual<=threshold when '=' then actual=threshold else false end)
      is not true then raise exception 'TARGET_NOT_MET'; end if;
  end if;
  return coalesce(r->'labels'->>(idx-1),case when slots>1 then idx||'回目' end);
end$$;

-- Internal only. Owner row is already locked by record_task_reward.
create function public.ge_claim(actor uuid, kind text, src text, version_id text,
    xp int, coins int, activate boolean, op text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare claim public.reward_claims%rowtype; delta int;
begin
  select * into claim from public.reward_claims where owner_id=actor and reward_type=kind and source_key=src;
  if not found then
    if not activate then return 0; end if;
    insert into public.reward_claims(owner_id,reward_type,source_key,rule_version,exp_amount,legacy_exp,coin_amount)
      values(actor,kind,src,version_id,case when version_id='legacy' then 0 else xp end,
        case when version_id='legacy' then xp end,coins) returning * into claim;
  else
    if (claim.state='active')=activate then raise exception 'CLAIM_CONFLICT'; end if;
    if coalesce(claim.legacy_exp,claim.exp_amount)<>xp then raise exception 'CLAIM_AMOUNT_MISMATCH'; end if;
    update public.reward_claims set state=case when activate then 'active' else 'revoked' end,
      activation_seq=activation_seq+activate::int where id=claim.id;
  end if;
  delta:=case when activate then claim.coin_amount else -claim.coin_amount end;
  if delta<>0 then
    insert into public.coin_transactions(owner_id,reward_claim_id,operation_key,amount)
      values(actor,claim.id,'p3:'||kind||':'||claim.id||':'||op,delta);
  end if;
  return delta;
end$$;

create function public.record_task_reward(cmd jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); op text:=cmd->>'operationId'; tid text:=cmd->>'taskId'; k text:=cmd->>'key';
  zone_id text:=cmd->>'timeZone'; stamp timestamptz; local_day date; label text;
  is_done boolean:=cmd->>'action'='complete'; src text:=jsonb_build_array(tid,k)::text;
  a public.account_state%rowtype; g public.user_growth%rowtype;
  s jsonb; t jsonb; previous jsonb; first_log jsonb; item jsonb; ev jsonb; ver text;
  xp int; change_xp int; change_coin int:=0; new_level int; n int; claim_id uuid; prior boolean;
begin
  if actor is null or not exists(select from public.profiles where id=actor and onboarding_completed)
    then raise insufficient_privilege; end if;
  if (length(op) between 1 and 200 and length(tid) between 1 and 200 and length(k) between 1 and 200
      and cmd->>'action' in ('complete','undo') and jsonb_typeof(cmd->'revision')='number'
      and cmd - array['operationId','taskId','key','timeZone','revision','day','action','logId','actual']='{}'::jsonb)
    is not true then raise exception 'INVALID_COMMAND'; end if;
  select * into strict a from public.account_state where user_id=actor for update;
  select * into strict g from public.user_growth where owner_id=actor for update;
  s:=a.snapshot;
  select x into previous from jsonb_array_elements(s->'expLogs') x where x->>'operationId'=op;
  if found then
    if (previous->>'sourceId'=tid and previous->>'periodKey'=k and (previous->>'sourceType'='task_complete')=is_done)
      is not true then raise exception 'OPERATION_CONFLICT'; end if;
    return jsonb_build_object('snapshot',s,'revision',a.revision,'netCoin',g.net_coin);
  end if;
  if (cmd->>'revision')::bigint<>a.revision or g.total_exp<>(s#>>'{profile,totalExp}')::bigint
    then raise exception 'STALE_REVISION'; end if;
  stamp:=clock_timestamp();
  if not exists(select from pg_timezone_names where name=zone_id) then raise exception 'INVALID_ZONE'; end if;
  local_day:=(stamp at time zone zone_id)::date;
  if local_day::text is distinct from cmd->>'day' then raise exception 'DAY_CHANGED'; end if;
  select x into strict t from jsonb_array_elements(s->'tasks') x where x->>'id'=tid and x->>'userId'=actor::text;
  select x into item from jsonb_array_elements(s->'taskLogs') x where x->>'taskId'=tid and x->>'periodKey'=k;
  select x into first_log from jsonb_array_elements(s->'expLogs') x
    where x->>'sourceId'=tid and x->>'periodKey'=k and x->>'sourceType'='task_complete' limit 1;
  prior:=not exists(select from public.reward_claims where owner_id=actor and reward_type='task' and source_key=src)
    and (first_log is not null or item is not null);
  if is_done then
    if item is not null or cmd ? 'logId' then raise exception 'ALREADY_DONE'; end if;
    if t->>'kind'='habit' then
      if t->>'goalId' is not null or t->>'milestoneId' is not null then raise exception 'INVALID_HABIT'; end if;
    elsif not exists(select from jsonb_array_elements(s->'goals') x where x->>'id'=t->>'goalId'
        and x->>'status'='active' and not x ? 'deletedAt') then raise exception 'INACTIVE_GOAL'; end if;
    label:=public.ge_slot(t,k,local_day,(cmd->>'actual')::numeric);
    if first_log is null and exists(select from public.reward_claims where owner_id=actor and reward_type='task' and source_key=src) then
      select coalesce(legacy_exp,exp_amount),rule_version into xp,ver from public.reward_claims
        where owner_id=actor and reward_type='task' and source_key=src;
    elsif first_log is null then
      ev:=t->'evaluation';
      xp:=coalesce(public.ge_task_exp(ev),(t->>'expReward')::int);
      ver:=case when ev is null then 'legacy' else 'standard-v1' end;
    else
      ev:=first_log->'evaluation'; xp:=(first_log->>'expDelta')::int; ver:=coalesce(first_log->>'ruleVersion','legacy');
    end if;
    item:=jsonb_strip_nulls(jsonb_build_object('id',gen_random_uuid(),'userId',actor,'taskId',tid,
      'periodKey',k,'slotLabel',label,'evaluation',ev,'ruleVersion',ver,'actual',cmd->'actual',
      'target',t->'target','expEarned',xp,'completedAt',stamp,'timeZone',zone_id));
    s:=jsonb_set(s,'{taskLogs}',jsonb_build_array(item)||(s->'taskLogs'));
  else
    if item is null or item->>'id' is distinct from cmd->>'logId' or
       ((item->>'completedAt')::timestamptz at time zone coalesce(item->>'timeZone','Asia/Tokyo'))::date
        is distinct from (stamp at time zone coalesce(item->>'timeZone','Asia/Tokyo'))::date
      then raise exception 'UNDO_NOT_ALLOWED'; end if;
    xp:=(item->>'expEarned')::int; ver:=coalesce(item->>'ruleVersion','legacy'); ev:=item->'evaluation';
    s:=jsonb_set(s,'{taskLogs}',coalesce((select jsonb_agg(x) from jsonb_array_elements(s->'taskLogs') x
      where x->>'id'<>item->>'id'),'[]'::jsonb));
  end if;
  if xp is null or xp not between 0 and 500 then raise exception 'INVALID_AMOUNT'; end if;
  change_xp:=case when is_done then xp else -xp end;
  -- An imported completion can be undone without deducting unearned Coin.
  if prior and not is_done then
    perform public.ge_claim(actor,'task',src,ver,xp,0,true,op);
  end if;
  change_coin:=public.ge_claim(actor,'task',src,ver,xp,case when prior then 0 else xp/10 end,is_done,op);
  select id into claim_id from public.reward_claims where owner_id=actor and reward_type='task' and source_key=src;
  insert into public.exp_history(owner_id,operation_key,source_key,reward_claim_id,amount,rule_version,occurred_at)
    values(actor,'task:'||op,src,claim_id,change_xp,ver,stamp);
  new_level:=public.ge_level(g.total_exp+change_xp);
  for n in greatest(least(new_level,g.level),g.imported_level)+1 .. greatest(new_level,g.level) loop
    change_coin:=change_coin+public.ge_claim(actor,'level',n::text,'level-v1',0,20,new_level>g.level,op);
  end loop;
  s:=jsonb_set(s,'{profile,totalExp}',to_jsonb(g.total_exp+change_xp));
  s:=jsonb_set(s,'{profile,updatedAt}',to_jsonb(stamp));
  s:=jsonb_set(s,'{expLogs}',jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'id',gen_random_uuid(),'userId',actor,'sourceType',case when is_done then 'task_complete' else 'adjustment' end,
    'operationId',op,'periodKey',k,'sourceId',tid,'evaluation',ev,'ruleVersion',ver,'expDelta',change_xp,
    'coinDelta',change_coin,'note',t->>'title','createdAt',stamp)))||(s->'expLogs'));
  update public.user_growth set total_exp=total_exp+change_xp, level=new_level, net_coin=net_coin+change_coin,
    completed_task_count=jsonb_array_length(s->'taskLogs'),state_version=state_version+1 where owner_id=actor;
  update public.account_state set snapshot=s,revision=revision+1 where user_id=actor;
  return jsonb_build_object('snapshot',s,'revision',a.revision+1,'netCoin',g.net_coin+change_coin);
end$$;

revoke all on function public.ge_claim(uuid,text,text,text,int,int,boolean,text),public.ge_slot(jsonb,text,date,numeric),
  public.ge_level(bigint),public.ge_task_exp(jsonb),public.ge_guard_snapshot(),public.record_task_reward(jsonb)
  from public,anon,authenticated;
grant execute on function public.ge_task_exp(jsonb),public.record_task_reward(jsonb) to authenticated;
commit;
