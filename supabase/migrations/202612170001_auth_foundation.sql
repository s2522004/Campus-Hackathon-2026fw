-- P1. Apply once after preflight. Never run schema.sql or the previous draft first.
-- Requires Supabase auth.users and auth.uid(). Existing account_state is untouched.
begin;
-- Accept only the original six-column profiles table, or a new installation.
-- Old profile data and all inbound foreign keys stay in place.
do $migration$
begin
  if to_regclass('public.profiles') is null then
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      display_name text not null default 'チャレンジャー' check (length(trim(display_name)) between 1 and 80),
      created_at timestamptz not null default now()
    );
  else
    if (select array_agg(attname::text || ':' || atttypid::regtype::text order by attname)
        from pg_attribute where attrelid='public.profiles'::regclass and attnum>0 and not attisdropped)
       is distinct from array['avatar_config:jsonb','created_at:timestamp with time zone',
        'display_name:text','id:uuid','total_exp:integer','updated_at:timestamp with time zone']
       or not exists (select from pg_constraint where conrelid='public.profiles'::regclass
           and contype='f' and confrelid='auth.users'::regclass)
       or exists (select from pg_policies where schemaname='public' and tablename='profiles'
           and policyname <> 'Users can manage own profile') then
      raise exception 'Unexpected profiles schema or policies. Stop and review before applying P1.';
    end if;
    -- Replace the legacy ALL policy with self_read below in this transaction.
    drop policy if exists "Users can manage own profile" on public.profiles;
  end if;
end
$migration$;

-- Existing rows receive Auth fields only on the first verified login.
alter table public.profiles
  add column email text,
  add column google_picture_url text check (google_picture_url like 'https://%'),
  add column account_created_at timestamptz,
  add column timezone text,
  add column onboarding_completed boolean not null default false,
  add column avatar_configured boolean not null default false,
  add column partner_configured boolean not null default false;
create table public.user_growth (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  total_exp bigint not null default 0 check (total_exp >= 0),
  level integer not null default 1 check (level between 1 and 100),
  net_coin bigint not null default 0,
  state_version bigint not null default 0 check (state_version >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  completed_task_count bigint not null default 0 check (completed_task_count >= 0),
  completed_goal_count integer not null default 0 check (completed_goal_count >= 0)
);
create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reward_type text not null,
  source_key text not null,
  rule_version text not null,
  coin_amount integer not null check (coin_amount >= 0),
  exp_amount integer not null default 0 check (exp_amount >= 0 and exp_amount % 10 = 0),
  state text not null default 'active' check (state in ('active','revoked')),
  activation_seq integer not null default 1 check (activation_seq > 0),
  granted_at timestamptz not null default now(),
  unique (owner_id, reward_type, source_key),
  unique (owner_id, id)
);
create table public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reward_claim_id uuid,
  operation_key text not null,
  amount bigint not null check (amount <> 0),
  occurred_at timestamptz not null default now(),
  unique (owner_id, operation_key),
  foreign key (owner_id, reward_claim_id) references public.reward_claims(owner_id, id)
);
create index coin_claim_idx on public.coin_transactions(owner_id,reward_claim_id);
create index coin_time_idx on public.coin_transactions(owner_id,occurred_at desc);
create table public.avatars (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  schema_version integer not null default 1,
  base_config jsonb not null default '{}' check (jsonb_typeof(base_config)='object')
);

create table public.conditions (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  scope_type text not null,
  scope_key text not null,
  score smallint not null default 100 check (score between 0 and 100),
  rule_version text not null default 'initial-v1',
  primary key (owner_id,scope_type,scope_key),
  check ((scope_type='overall' and scope_key='overall') or
    (scope_type='dimension' and scope_key in ('hygiene','grooming','vitality','roomCleanliness','goalEngagement')))
);
alter table public.conditions enable row level security;
create policy self_read on public.conditions for select to authenticated using (owner_id = (select auth.uid()));
alter table public.profiles enable row level security;
alter table public.user_growth enable row level security;
alter table public.reward_claims enable row level security;
alter table public.coin_transactions enable row level security;
alter table public.avatars enable row level security;
revoke all on public.profiles, public.user_growth, public.reward_claims,
  public.coin_transactions, public.avatars, public.conditions from public, anon, authenticated;
grant select on public.profiles, public.user_growth, public.reward_claims,
  public.coin_transactions, public.avatars, public.conditions to authenticated;
create policy self_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy self_read on public.user_growth for select to authenticated using (owner_id = (select auth.uid()));
create policy self_read on public.reward_claims for select to authenticated using (owner_id = (select auth.uid()));
create policy self_read on public.coin_transactions for select to authenticated using (owner_id = (select auth.uid()));
create policy self_read on public.avatars for select to authenticated using (owner_id = (select auth.uid()));

-- auth.users is the only identity source. No user ID or amount arguments.
create function public.initialize_account()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  claim_id uuid;
  account auth.users%rowtype;
  picture text;
  done boolean;
begin
  select * into account from auth.users where id=actor
    and email_confirmed_at is not null and email is not null and is_anonymous is false
    and raw_app_meta_data->>'provider' in ('google','email');
  if not found then raise insufficient_privilege; end if;

  if account.raw_app_meta_data->>'provider'='google' then
    picture := coalesce(account.raw_user_meta_data->>'picture',account.raw_user_meta_data->>'avatar_url');
  end if;

  -- This insert serializes concurrent first logins. The transaction creates all
  -- dependent rows or none. A later login must never reinitialize existing data.
  insert into public.profiles(id, email, display_name, google_picture_url, account_created_at)
  values (actor, account.email, left(coalesce(
    nullif(btrim(account.raw_user_meta_data->>'full_name'),''),
    nullif(btrim(account.raw_user_meta_data->>'name'),''), 'チャレンジャー'),80),
    case when picture like 'https://%' and length(picture)<=2048 then picture end, account.created_at)
  on conflict (id) do update set
    email=excluded.email, google_picture_url=excluded.google_picture_url,
    account_created_at=excluded.account_created_at
    where profiles.account_created_at is null;
  if not found then
    select onboarding_completed into strict done from public.profiles where id=actor;
    return done;
  end if;

  insert into public.avatars(owner_id) values (actor);
  insert into public.user_growth(owner_id) values (actor);
  insert into public.conditions(owner_id,scope_type,scope_key)
    select actor, case when k='overall' then 'overall' else 'dimension' end, k
    from unnest(array['overall','hygiene','grooming','vitality','roomCleanliness','goalEngagement']) k;
  insert into public.reward_claims(owner_id,reward_type,source_key,rule_version,coin_amount)
    values (actor,'signup','signup','signup-v1',100) returning id into claim_id;
  insert into public.coin_transactions(owner_id,reward_claim_id,operation_key,amount)
    values (actor,claim_id,'signup',100);
  update public.user_growth set net_coin=net_coin+100, state_version=state_version+1 where owner_id=actor;
  return false;
end;
$$;

-- Only the display-name step exists. No permission to change identity or growth.
create function public.complete_onboarding(p_display_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if p_display_name is null or length(btrim(p_display_name)) not between 1 and 80
     or p_display_name ~ '[[:cntrl:]]' then raise invalid_parameter_value; end if;
  update public.profiles set display_name=btrim(p_display_name), onboarding_completed=true
    where id=auth.uid() and not onboarding_completed;
  if not found and not exists(select 1 from public.profiles where id=auth.uid())
    then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.initialize_account(), public.complete_onboarding(text) from public, anon, authenticated;
grant execute on function public.initialize_account(), public.complete_onboarding(text) to authenticated;
commit;
