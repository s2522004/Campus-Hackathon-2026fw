-- P6-A. Apply once. Never award on migration. Keep contracts even after a goal disappears.
begin;
lock table public.account_state in share row exclusive mode;
create table public.goal_reward_terms (
  owner_id uuid references public.profiles(id) on delete cascade,
  goal_id text not null,
  size text check(size in ('XS','S','M','L','XL')),
  excluded boolean not null default false,
  primary key(owner_id,goal_id)
);
create table public.goal_log_origin (
  owner_id uuid references public.profiles(id) on delete cascade,
  log_id text not null,
  goal_id text not null,
  primary key(owner_id,log_id)
);
alter table public.goal_reward_terms enable row level security;
alter table public.goal_log_origin enable row level security;
revoke all on public.goal_reward_terms, public.goal_log_origin from public,anon,authenticated;

insert into public.goal_reward_terms(owner_id,goal_id,excluded)
select a.user_id,g->>'id',coalesce(g->>'status'='completed' or g->>'archivedFrom'='completed',false)
from public.account_state a cross join lateral jsonb_array_elements(a.snapshot->'goals') g;

-- Anchor historical completions to their current goal. Subsequent edits cannot recycle the same log.
insert into public.goal_log_origin
select a.user_id,l->>'id',t->>'goalId' from public.account_state a
cross join lateral jsonb_array_elements(a.snapshot->'taskLogs') l
join lateral jsonb_array_elements(a.snapshot->'tasks') t on t->>'id'=l->>'taskId'
where t->>'goalId' is not null and l->>'id' is not null and l->>'userId'=a.user_id::text
on conflict do nothing;

create function public.ge_goal_rewards() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=new.user_id; s jsonb:=new.snapshot;
  prior jsonb:=case when tg_op='INSERT' then '{"goals":[],"taskLogs":[]}'::jsonb else old.snapshot end;
  g jsonb; prev jsonb; gid text; chosen text; terms public.goal_reward_terms%rowtype;
  goals jsonb:='[]'; xp int; coins int; stamp timestamptz:=clock_timestamp();
begin
  -- guard_account_rewards has already checked that clients cannot write taskLogs or expLogs.
  if s->'taskLogs' is distinct from prior->'taskLogs' then
    insert into public.goal_log_origin
    select actor,l->>'id',t->>'goalId' from jsonb_array_elements(s->'taskLogs') l
    join jsonb_array_elements(s->'tasks') t on t->>'id'=l->>'taskId'
    where l->>'userId'=actor::text and t->>'goalId' is not null
      and not exists(select from jsonb_array_elements(prior->'taskLogs') oldlog where oldlog->>'id'=l->>'id')
    on conflict do nothing;
  end if;
  if s->'goals'=prior->'goals' then return new; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(s->'goals') x)<>jsonb_array_length(s->'goals')
    then raise exception 'INVALID_GOAL_IDS'; end if;
  for g in select value from jsonb_array_elements(s->'goals') loop
    gid:=g->>'id';
    chosen:=g->>'rewardSize';
    select x into prev from jsonb_array_elements(prior->'goals') x where x->>'id'=gid;
    insert into public.goal_reward_terms(owner_id,goal_id,size,excluded)
      values(actor,gid,chosen,coalesce(g->>'status'='completed' or g->>'archivedFrom'='completed',false))
      on conflict do nothing;
    select * into strict terms from public.goal_reward_terms where owner_id=actor and goal_id=gid;
    g:=g-'rewardExcluded'-'rewardSize';
    if terms.excluded then
      g:=g||'{"rewardExcluded":true}'::jsonb;
    else
      if terms.size is null and chosen is not null then
        update public.goal_reward_terms set size=chosen where owner_id=actor and goal_id=gid;
        terms.size:=chosen;
      end if;
      if terms.size is not null then g:=g||jsonb_build_object('rewardSize',terms.size); end if;
      if prev->>'status'='active' and g->>'status'='completed' and terms.size is not null
          and not (g ? 'deletedAt') and not (prev ? 'deletedAt') and g->>'userId'=actor::text
          and not exists(select from public.reward_claims where owner_id=actor and reward_type='goal_final' and source_key=gid)
          and exists(select from jsonb_array_elements(s->'taskLogs') l
            join public.goal_log_origin o on o.owner_id=actor and o.log_id=l->>'id' and o.goal_id=gid) then
        select v.x,v.c into strict xp,coins from (values ('XS',100,30),('S',300,100),('M',500,200),
          ('L',1000,500),('XL',2000,1000)) v(sz,x,c) where v.sz=terms.size;
        perform public.ge_claim(actor,'goal_final',gid,'goal-v1',xp,coins,true,'goal:'||new.revision);
        -- Leave level unchanged until zz_apply_streaks settles all level crossings.
        update public.user_growth set total_exp=total_exp+xp,net_coin=net_coin+coins where owner_id=actor;
        if not found then raise exception 'MISSING_GROWTH'; end if;
        s:=jsonb_set(s,'{expLogs}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),
          'userId',actor,'sourceType','goal_complete','sourceId',gid,'goalSize',terms.size,
          'expDelta',xp,'coinDelta',coins,'note',g->>'title','createdAt',stamp))||(s->'expLogs'));
      end if;
    end if;
    goals:=goals||jsonb_build_array(g);
  end loop;
  new.snapshot:=jsonb_set(s,'{goals}',goals);
  return new;
end$$;
revoke all on function public.ge_goal_rewards() from public,anon,authenticated;
create trigger zy_goal_rewards before insert or update on public.account_state
  for each row execute function public.ge_goal_rewards();
commit;
