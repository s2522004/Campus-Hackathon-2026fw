-- P5-A. Apply once after P3-D. No changes to existing rewards or furniture.
begin;
create table public.shop_frames (
  id text primary key check (id ~ '^frame_[a-z0-9_]+$'),
  title text not null,
  price integer not null check (price > 0),
  min_level integer not null default 1 check (min_level between 1 and 100),
  starts_at timestamptz, ends_at timestamptz,
  check (starts_at < ends_at)
);
insert into public.shop_frames(id,title,price,min_level) values
 ('frame_mint','若葉のリース',30,1), ('frame_sunset','夕焼けのリボン',60,1), ('frame_night','星降る夜',100,2);

create table public.owned_frames (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  frame_id text not null references public.shop_frames(id),
  paid integer not null check (paid > 0),
  acquired_at timestamptz not null default now(),
  equipped boolean not null default false,
  primary key(owner_id,frame_id)
);
create unique index one_profile_frame on public.owned_frames(owner_id) where equipped;
alter table public.shop_frames enable row level security;
alter table public.owned_frames enable row level security;
revoke all on public.shop_frames,public.owned_frames from public,anon,authenticated;

-- Never trust shop data in a client snapshot, including on first insert.
create function public.ge_sync_frames() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.snapshot := jsonb_set(new.snapshot,'{shopState}',(
    select jsonb_build_object('owned',coalesce(jsonb_agg(frame_id order by frame_id),'[]'::jsonb),
      'equipped',max(frame_id) filter(where equipped))
    from public.owned_frames where owner_id=new.user_id));
  return new;
end$$;
revoke all on function public.ge_sync_frames() from public,anon,authenticated;
create trigger zzzz_sync_frames before insert or update on public.account_state
  for each row execute function public.ge_sync_frames();

create function public.profile_shop() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('userId',g.owner_id,'balance',g.net_coin,'level',g.level,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'title',f.title,'price',f.price,'level',f.min_level,
      'starts',f.starts_at,'ends',f.ends_at,
      'selling',(f.starts_at is null or now()>=f.starts_at) and (f.ends_at is null or now()<f.ends_at),
      'owned',o.frame_id is not null,'equipped',coalesce(o.equipped,false)) order by f.price,f.id)
      from public.shop_frames f left join public.owned_frames o on o.frame_id=f.id and o.owner_id=g.owner_id),
      '[]'::jsonb))
  from public.user_growth g where g.owner_id=auth.uid()
$$;

create function public.change_profile_frame(actor_id uuid, expected_revision bigint,
  intent text, item text, quoted_price integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid(); a public.account_state%rowtype; g public.user_growth%rowtype;
  f public.shop_frames%rowtype; owned boolean; wearing boolean; stamp timestamptz;
begin
  if actor is null or actor_id is distinct from actor or intent is null or intent not in ('buy','equip','remove')
    then raise insufficient_privilege; end if;
  -- Same lock order as record_task_reward. Never accept a client-supplied balance.
  select * into strict a from public.account_state where user_id=actor for update;
  select * into strict g from public.user_growth where owner_id=actor for update;
  select * into strict f from public.shop_frames where id=item for share;
  select equipped into wearing from public.owned_frames where owner_id=actor and frame_id=item;
  owned:=found;
  if intent<>'buy' and not owned then raise exception 'NOT_OWNED'; end if;
  -- A repeated request that has already reached its desired state costs nothing.
  if not ((intent='buy' and owned) or (intent='equip' and coalesce(wearing,false))
          or (intent='remove' and not coalesce(wearing,false))) then
    if expected_revision is distinct from a.revision then raise exception 'STALE'; end if;
    if intent='buy' then
      stamp:=clock_timestamp();
      if quoted_price is distinct from f.price then raise exception 'PRICE_CHANGED'; end if;
      if stamp<f.starts_at or stamp>=f.ends_at then raise exception 'NOT_ON_SALE'; end if;
      if g.level<f.min_level then raise exception 'LEVEL_REQUIRED'; end if;
      if g.net_coin<f.price then raise exception 'INSUFFICIENT'; end if;
      insert into public.owned_frames(owner_id,frame_id,paid) values(actor,item,f.price);
      insert into public.coin_transactions(owner_id,operation_key,amount)
        values(actor,'shop:'||item,-f.price);
      update public.user_growth set net_coin=net_coin-f.price where owner_id=actor;
      a.snapshot:=jsonb_set(a.snapshot,'{expLogs}',jsonb_build_array(jsonb_build_object(
        'id',gen_random_uuid(),'userId',actor,'sourceType','purchase','sourceId',item,
        'expDelta',0,'coinDelta',-f.price,'note','飾り枠の購入 · '||f.title,'createdAt',stamp))
        ||(a.snapshot->'expLogs'));
    else
      update public.owned_frames set equipped=false where owner_id=actor and equipped;
      if intent='equip' then
        update public.owned_frames set equipped=true where owner_id=actor and frame_id=item;
      end if;
    end if;
    -- P3 triggers refresh the versioned balance and conditions in this transaction.
    update public.account_state set snapshot=a.snapshot,revision=revision+1 where user_id=actor returning * into a;
  end if;
  return jsonb_build_object('revision',a.revision,'snapshot',a.snapshot,'shop',public.profile_shop());
end$$;
revoke all on function public.profile_shop(), public.change_profile_frame(uuid,bigint,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.profile_shop(), public.change_profile_frame(uuid,bigint,text,text,integer)
  to authenticated;
commit;
