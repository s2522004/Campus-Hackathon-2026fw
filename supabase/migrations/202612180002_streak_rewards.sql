-- P3-C, after 202612180001. No settlement before activation.
begin;
lock table public.account_state in share row exclusive mode;
alter table public.user_growth add column streak_day date;
create table public.streak_periods (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check(scope in ('user','goal','task','daily')),
  entity text not null,
  unit text not null check(unit in ('day','week')),
  period_start date not null,
  required int not null check(required>0),
  done int not null check(done between 0 and required),
  primary key(owner_id,scope,entity,unit,period_start)
);
alter table public.streak_periods enable row level security;
revoke all on public.streak_periods from public,anon,authenticated;
grant select on public.streak_periods to authenticated;
create policy self_read on public.streak_periods for select to authenticated using(owner_id=(select auth.uid()));

-- Use P3-B's occurrence validator for scheduled dates. A target is checked at completion only.
create function public.ge_day_slots(s jsonb,d date,zone_name text)
returns table(task_id text,goal_id text,frequency text,fulfilled boolean)
language plpgsql stable set search_path='' as $$
declare t jsonb; f text; base text; amount int; k text; log jsonb; slot_date date;
begin
  for t in select * from jsonb_array_elements(s->'tasks') loop
    f:=t->>'frequencyType';
    if t->>'kind' is distinct from 'habit' and not exists(
      select from jsonb_array_elements(s->'goals') x where x->>'id'=t->>'goalId'
      and x->>'status'='active' and not x ? 'deletedAt') then continue; end if;
    if f in ('once','deadline') and t->>'dueDate' is distinct from d::text then continue; end if;
    slot_date:=d;
    -- Retain a short final week through Sunday even if its schedule ended midweek.
    if f='weekly' and (t#>>'{schedule,end}')::date between date_trunc('week',d::timestamp)::date and d then
      slot_date:=(t#>>'{schedule,end}')::date;
    end if;
    base:=case when f='weekly' then to_char(d,'IYYY-"W"IW') when f='daily' then d::text else 'once' end;
    amount:=case when f='weekly' then coalesce((t#>>'{schedule,weeklyCount}')::int,1)
      when f='daily' then coalesce(jsonb_array_length(t#>'{schedule,labels}'),1) else 1 end;
    for i in 1..least(amount,24) loop
      k:=base||case when i=1 then '' else '#'||i end;
      begin
        -- A rest today does not remove a floating slot for the whole week.
        if f='weekly' and extract(isodow from slot_date)<7 and (t#>>'{schedule,end}') is distinct from slot_date::text then
          perform public.ge_slot(t-'target'-'exceptions',k,slot_date,null);
        else
          perform public.ge_slot(t-'target',k,slot_date,null);
        end if;
      exception when raise_exception then continue;
      end;
      select x into log from jsonb_array_elements(s->'taskLogs') x where x->>'taskId'=t->>'id' and x->>'periodKey'=k;
      if base='once' and log is not null and ((log->>'completedAt')::timestamptz at time zone zone_name)::date<>d
        then continue; end if;
      return query select t->>'id',t->>'goalId',f,log is not null;
    end loop;
  end loop;
end$$;

create function public.ge_collect_day(actor uuid,s jsonb,d date,zone_name text) returns void
language plpgsql set search_path='' as $$
declare monday date:=date_trunc('week',d::timestamp)::date;
begin
  delete from public.streak_periods where owner_id=actor and
    ((unit='day' and period_start=d) or (unit='week' and period_start=monday));
  insert into public.streak_periods(owner_id,scope,entity,unit,period_start,required,done)
  with slots as materialized (
    select *,case when frequency='weekly' then 'week' else 'day' end as u
    from public.ge_day_slots(s,d,zone_name)
  ), groups as (
    select 'task' as kind,task_id as id,u,fulfilled from slots where frequency in ('daily','weekly')
    union all select 'goal',goal_id,u,fulfilled from slots where goal_id is not null
    union all select 'daily','all','day',fulfilled from slots where frequency<>'weekly'
  ), activity as (
    select exists(select from jsonb_array_elements(s->'taskLogs') x
      where ((x->>'completedAt')::timestamptz at time zone zone_name)::date=d) as hit
  )
  select actor,kind,id,u,case when u='week' then monday else d end,count(*)::int,sum(fulfilled::int)::int
  from groups group by kind,id,u
  union all select actor,'user','all','day',d,1,hit::int from activity
    where hit or exists(select from slots where frequency<>'weekly');
end$$;

create function public.ge_streaks(actor uuid,d date)
returns table(scope text,entity text,unit text,current_count int,best int)
language sql stable set search_path='' as $$
  with steps as (
    select p.*,sum((p.done<p.required)::int) over(partition by p.scope,p.entity,p.unit order by p.period_start) as run
    from public.streak_periods p where p.owner_id=actor and p.scope<>'daily'
      and (p.done=p.required or p.period_start+case when p.unit='week' then 6 else 0 end<d)
  ), runs as (
    select scope,entity,unit,run,count(*) filter(where required=done)::int as n
    from steps group by scope,entity,unit,run
  )
  select scope,entity,unit,(array_agg(n order by run desc))[1],max(n) from runs group by scope,entity,unit
$$;

create function public.ge_streak_bonus(kind text,n integer) returns int
language sql immutable set search_path='' as $$
  select case kind when 'task' then t when 'goal' then g when 'user' then u end
  from (values (3,10,20,30),(7,20,50,70),(14,40,100,140),(30,80,200,300),
    (60,150,400,600),(100,250,600,1000),(180,400,1000,1800),(365,800,2000,3650)) v(mark,t,g,u)
  where mark=n
$$;

-- Runs after guard_account_rewards. Only the locked row and server clock are used.
create function public.ge_apply_streaks() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=new.user_id; g public.user_growth%rowtype; zone_name text; d date; cursor_day date;
  s jsonb:=new.snapshot; summary jsonb; entry record; dx int; dc int; total bigint; lvl int;
  op text:='bonus:'||new.revision; claim_id uuid; daily_done int:=0; daily_total int:=0;
  stamp timestamptz:=clock_timestamp(); awards jsonb:='[]'; level_coins int:=0; hundred boolean;
begin
  select * into strict g from public.user_growth where owner_id=actor for update;
  select coalesce(nullif(timezone,''),'Asia/Tokyo') into strict zone_name from public.profiles where id=actor;
  d:=(stamp at time zone zone_name)::date;
  if d<g.streak_day then raise exception 'DAY_ALREADY_CLOSED'; end if;
  cursor_day:=g.streak_day+1;
  while cursor_day<d loop
    perform public.ge_collect_day(actor,old.snapshot,cursor_day,zone_name);
    cursor_day:=cursor_day+1;
  end loop;
  perform public.ge_collect_day(actor,s,d,zone_name);
  select coalesce(max(required),0),coalesce(max(done),0) into daily_total,daily_done
    from public.streak_periods where owner_id=actor and scope='daily' and period_start=d;
  select coalesce(jsonb_agg(jsonb_build_object('scope',scope,'id',entity,'unit',unit,
    'current',current_count,'best',best) order by scope,entity,unit),'[]'::jsonb) into summary
    from public.ge_streaks(actor,d);
  total:=g.total_exp;
  for entry in
    with wanted as (
      select 'daily' as kind,d::text as src,30 as xp,10 as coins,'全予定達成' as title
      where daily_total>0 and daily_total=daily_done
      union all
      select 'streak',jsonb_build_array(x->>'scope',x->>'id',x->>'unit',m)::text,
        public.ge_streak_bonus(x->>'scope',m),public.ge_streak_bonus(x->>'scope',m)/10,
        case x->>'scope' when 'user' then '全体' when 'goal' then '目標' else 'タスク' end||
          ' · '||m||case x->>'unit' when 'day' then '日連続' else '週連続' end
      from jsonb_array_elements(summary) x cross join unnest(array[3,7,14,30,60,100,180,365]) m
      where (x->>'best')::int>=m
    ), active as (
      select * from public.reward_claims where owner_id=actor and state='active'
        and (reward_type='streak' or (reward_type='daily' and source_key=d::text))
    )
    select coalesce(w.kind,a.reward_type) as kind,coalesce(w.src,a.source_key) as src,
      coalesce(w.xp,a.exp_amount) as xp,coalesce(w.coins,a.coin_amount) as coins,w.kind is not null as activate,
      coalesce(w.title,case a.reward_type when 'daily' then '全予定達成の取消' else '連続達成の訂正' end) as title
    from wanted w full join active a on a.reward_type=w.kind and a.source_key=w.src
    where w.kind is null or a.id is null
  loop
    dx:=case when entry.activate then entry.xp else -entry.xp end;
    hundred:=false;
    if entry.kind='streak' and entry.activate then
      hundred:=entry.src::jsonb->>2='day' and entry.src::jsonb->>3='100'
        and not exists(select from public.reward_claims where owner_id=actor and reward_type=entry.kind and source_key=entry.src);
    end if;
    dc:=public.ge_claim(actor,entry.kind,entry.src,'streak-v1',entry.xp,entry.coins,entry.activate,op);
    select id into strict claim_id from public.reward_claims where owner_id=actor and reward_type=entry.kind and source_key=entry.src;
    insert into public.exp_history(owner_id,operation_key,source_key,reward_claim_id,amount,rule_version)
      values(actor,op||':'||claim_id,entry.src,claim_id,dx,'streak-v1');
    total:=total+dx;
    g.net_coin:=g.net_coin+dc;
    awards:=awards||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'userId',actor,'sourceType','bonus',
      'sourceId',entry.src,'hundredDays',hundred,'expDelta',dx,'coinDelta',dc,'createdAt',stamp,'note',entry.title));
  end loop;
  lvl:=public.ge_level(total);
  for n in greatest(least(lvl,g.level),g.imported_level)+1 .. greatest(lvl,g.level) loop
    level_coins:=level_coins+public.ge_claim(actor,'level',n::text,'level-v1',0,20,lvl>g.level,op);
  end loop;
  if level_coins<>0 then
    awards:=awards||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'userId',actor,'sourceType','bonus',
      'sourceId','level','expDelta',0,'coinDelta',level_coins,'createdAt',stamp,'note','レベル報酬の調整'));
  end if;
  update public.user_growth set total_exp=total,level=lvl,net_coin=g.net_coin+level_coins,streak_day=d,
    current_streak=coalesce((select (x->>'current')::int from jsonb_array_elements(summary) x where x->>'scope'='user'),0),
    state_version=state_version+1 where owner_id=actor;
  s:=jsonb_set(s,'{profile,totalExp}',to_jsonb(total));
  s:=jsonb_set(s,'{expLogs}',awards||(s->'expLogs'));
  new.snapshot:=jsonb_set(s,'{streakState}',jsonb_build_object('day',d,'records',summary,
    'required',daily_total,'done',daily_done,'netCoin',g.net_coin+level_coins));
  return new;
end$$;

create trigger zz_apply_streaks before update on public.account_state
  for each row execute function public.ge_apply_streaks();

-- Keep the public signature and operation idempotency. Read back trigger adjustments.
alter function public.record_task_reward(jsonb) rename to ge_record_base;
revoke all on function public.ge_record_base(jsonb) from public,anon,authenticated;
create function public.record_task_reward(cmd jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
  perform public.ge_record_base(cmd);
  select jsonb_build_object('snapshot',a.snapshot,'revision',a.revision,'netCoin',g.net_coin)
    into strict result from public.account_state a join public.user_growth g on g.owner_id=a.user_id
    where a.user_id=actor;
  return result;
end$$;

revoke all on function public.ge_day_slots(jsonb,date,text),public.ge_collect_day(uuid,jsonb,date,text),
  public.ge_streaks(uuid,date),public.ge_streak_bonus(text,int),public.ge_apply_streaks(),
  public.record_task_reward(jsonb) from public,anon,authenticated;
grant execute on function public.record_task_reward(jsonb) to authenticated;
commit;
