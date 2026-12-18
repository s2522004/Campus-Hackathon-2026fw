-- P3-D. Apply once after the P3-C migration.
begin;
lock table public.account_state in share row exclusive mode;
alter table public.user_growth add column condition_day date;
alter table public.conditions drop constraint conditions_check,
  add constraint conditions_scope_check check (
    (scope_type='overall' and scope_key='overall') or
    (scope_type='dimension' and scope_key in ('hygiene','grooming','vitality','roomCleanliness','goalEngagement')) or
    (scope_type='goal' and length(scope_key)>0)
  );

create table public.condition_days (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check(kind in ('dimension','goal')),
  entity text not null,
  day date not null,
  done integer not null check(done>=0),
  missed integer not null check(missed>=0),
  consecutive_misses integer not null check(consecutive_misses>=0),
  score integer not null check(score between 0 and 100),
  primary key(owner_id,kind,entity,day)
);
create index condition_day_idx on public.condition_days(owner_id,day);
alter table public.condition_days enable row level security;
revoke all on public.condition_days from public,anon,authenticated;
grant select on public.condition_days to authenticated;
create policy self_read on public.condition_days for select to authenticated using(owner_id=(select auth.uid()));

create function public.ge_condition_scopes(t jsonb)
returns table(kind text,entity text)
language sql immutable set search_path='' as $$
  select distinct 'dimension',tag from jsonb_array_elements_text(coalesce(t->'conditionTags',
    case when t->>'goalId' is not null then '["goalEngagement"]'::jsonb else '[]'::jsonb end)) tag
    where tag in ('hygiene','grooming','vitality','roomCleanliness','goalEngagement')
  union all select 'goal',t->>'goalId' where t->>'goalId' is not null
$$;

-- Recover on the completion date; evaluate outstanding slots only at their deadline.
create function public.ge_condition_counts(s jsonb,d date,closed boolean,zone_name text)
returns table(kind text,entity text,done int,missed int)
language sql stable set search_path='' as $$
  with facts as (
    select x->'conditionSource' as source, true as hit
    from jsonb_array_elements(s->'taskLogs') x
    where x ? 'conditionSource' and ((x->>'completedAt')::timestamptz at time zone zone_name)::date=d
    union all
    select t,false
    from public.ge_day_slots(s,d,zone_name) slot
    join jsonb_array_elements(s->'tasks') t on t->>'id'=slot.task_id
    where closed and not slot.fulfilled and (slot.frequency<>'weekly' or
      least(d+(7-extract(isodow from d)::integer),(t#>>'{schedule,end}')::date)=d)
  )
  select a.kind,a.entity,count(*) filter(where hit)::int,count(*) filter(where not hit)::int
    from facts cross join lateral public.ge_condition_scopes(source) a group by a.kind,a.entity
$$;

create function public.ge_condition_score(opening integer,hits integer,miss_run integer,
    recent_done bigint,recent_missed bigint,adjust boolean) returns integer
language sql immutable strict set search_path='' as $$
  with base as (select (array[0,3,5,8,12])[least(miss_run,4)+1] as penalty)
  select greatest(0,least(100,opening+least(20,hits*10)-least(20,penalty+
    case when adjust and recent_done+recent_missed>0 then
      round(penalty*recent_missed::numeric/(2*(recent_done+recent_missed)))::int else 0 end)))
    from base
$$;

create function public.ge_condition_day(actor uuid,s jsonb,d date,closed boolean,zone_name text,adjust boolean)
returns void language plpgsql set search_path='' as $$
declare fact record; prior public.condition_days%rowtype; hits bigint; misses bigint; run int;
begin
  -- Remove only the day being evaluated. An undo of the last slot restores the prior baseline.
  delete from public.condition_days where owner_id=actor and day=d;
  for fact in select * from public.ge_condition_counts(s,d,closed,zone_name) loop
    select * into prior from public.condition_days where owner_id=actor and kind=fact.kind and entity=fact.entity
      and day<d order by day desc limit 1;
    select coalesce(sum(done),0)+fact.done,coalesce(sum(missed),0)+fact.missed into hits,misses
      from public.condition_days where owner_id=actor and kind=fact.kind and entity=fact.entity and day between d-6 and d-1;
    run:=case when fact.missed>0 then coalesce(prior.consecutive_misses,0)+1 else 0 end;
    insert into public.condition_days(owner_id,kind,entity,day,done,missed,consecutive_misses,score)
      values(actor,fact.kind,fact.entity,d,fact.done,fact.missed,run,
        public.ge_condition_score(coalesce(prior.score,100),fact.done,run,hits,misses,adjust));
  end loop;
end$$;

create function public.ge_apply_conditions() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=new.user_id; s jsonb:=new.snapshot; prior_day date; today date; zone_name text;
  dims jsonb; goals jsonb; active_axes jsonb; total int; adjust boolean:=tg_argv[0]::boolean;
begin
  if exists(select from jsonb_array_elements(s->'tasks') t where t ? 'conditionTags'
      and not (jsonb_typeof(t->'conditionTags')='array' and
        t->'conditionTags' <@ '["hygiene","grooming","vitality","roomCleanliness","goalEngagement"]'::jsonb))
    then raise exception 'INVALID_CONDITION_TAGS'; end if;
  if adjust is null then raise exception 'CONDITION_RULE_REQUIRED'; end if;
  select condition_day,streak_day into strict prior_day,today from public.user_growth where owner_id=actor for update;
  select coalesce(nullif(timezone,''),'Asia/Tokyo') into strict zone_name from public.profiles where id=actor;
  if today is null or prior_day>today then raise exception 'INVALID_CONDITION_DAY'; end if;

  -- Only new completions get a frozen source. Existing logs are never re-tagged.
  if s->'taskLogs' is distinct from old.snapshot->'taskLogs' and
      jsonb_array_length(s->'taskLogs')>jsonb_array_length(old.snapshot->'taskLogs') then
    select jsonb_set(s,'{taskLogs,0,conditionSource}',jsonb_build_object(
      'conditionTags',coalesce(t->'conditionTags',case when t->>'goalId' is not null
        then '["goalEngagement"]'::jsonb else '[]'::jsonb end),'goalId',t->'goalId'))
      into strict s from jsonb_array_elements(s->'tasks') t where t->>'id'=s#>>'{taskLogs,0,taskId}';
  end if;
  while prior_day<today loop
    perform public.ge_condition_day(actor,old.snapshot,prior_day,true,zone_name,adjust);
    prior_day:=prior_day+1;
  end loop;
  perform public.ge_condition_day(actor,s,today,false,zone_name,adjust);

  -- Keep inactive scopes frozen, but do not include them in the overall average.
  insert into public.conditions(owner_id,scope_type,scope_key,score,rule_version)
    select actor,scope_type,scope_key,coalesce((
      select score from public.condition_days h where h.owner_id=actor and h.kind=c.scope_type
        and h.entity=c.scope_key order by day desc limit 1),100),'condition-v1'
    from (
      select scope_type,scope_key from public.conditions where owner_id=actor and scope_type='dimension'
      union select 'goal',x->>'id' from jsonb_array_elements(s->'goals') x where not x ? 'deletedAt'
    ) c
    on conflict(owner_id,scope_type,scope_key) do update set score=excluded.score,rule_version=excluded.rule_version;
  with active as (
    select distinct a.entity from jsonb_array_elements(s->'tasks') t
      cross join lateral public.ge_condition_scopes(t) a
      where a.kind='dimension' and t->'isActive'='true'::jsonb and not t ? 'deletedAt' and
        (t->>'kind'='habit' or exists(select from jsonb_array_elements(s->'goals') x
          where x->>'id'=t->>'goalId' and x->>'status'='active' and not x ? 'deletedAt'))
  )
  select jsonb_object_agg(scope_key,case when entity is null then 100 else score end),
    coalesce(jsonb_agg(entity order by entity) filter(where entity is not null),'[]'::jsonb),
    coalesce(round(avg(score) filter(where entity is not null)),100)::int
    into dims,active_axes,total from public.conditions c left join active on scope_key=entity
    where c.owner_id=actor and scope_type='dimension';
  select coalesce(jsonb_object_agg(scope_key,score),'{}'::jsonb) into goals from public.conditions
    where owner_id=actor and scope_type='goal' and exists(select from jsonb_array_elements(s->'goals') x
      where x->>'id'=scope_key and x->>'status'='active' and not x ? 'deletedAt');
  update public.conditions set score=total,rule_version='condition-v1' where owner_id=actor and scope_type='overall';
  update public.user_growth set condition_day=today where owner_id=actor;
  new.snapshot:=jsonb_set(s,'{conditionState}',jsonb_build_object('day',today,'activeAxes',active_axes,
    'conditions',dims||jsonb_build_object('overall',total),'goalConditions',goals));
  return new;
end$$;
revoke all on function public.ge_condition_scopes(jsonb), public.ge_condition_counts(jsonb,date,boolean,text),
  public.ge_condition_score(integer,integer,integer,bigint,bigint,boolean),
  public.ge_condition_day(uuid,jsonb,date,boolean,text,boolean),public.ge_apply_conditions()
  from public,anon,authenticated;

-- Alphabetical order: guard_account_rewards, zz_apply_streaks, zzz_conditions.
create trigger zzz_conditions before update on public.account_state
  for each row execute function public.ge_apply_conditions('true');
commit;
