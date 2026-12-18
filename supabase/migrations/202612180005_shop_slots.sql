-- P5-C. Apply once after 004. Preserve frame ownership, RPC clients and purchase keys.
begin;
alter table public.shop_frames
  drop constraint shop_frames_id_check,
  add column slot text not null default 'frame' check(slot in ('frame','outfit','tabletop','background')),
  add column released boolean not null default true,
  add constraint shop_item_id_slot check (id ~ ('^'||slot||'_[a-z0-9_]+$')),
  add unique (id,slot);
-- Keep existing rows released. New products must opt in explicitly.
alter table public.shop_frames alter column released set default false;
alter table public.owned_frames
  add column slot text not null default 'frame',
  add foreign key(frame_id,slot) references public.shop_frames(id,slot);
create unique index one_item_per_slot on public.owned_frames(owner_id,slot) where equipped;
drop index public.one_profile_frame;
insert into public.shop_frames(id,slot,title,price,released) values
 ('outfit_starry_hoodie','outfit','星空パーカー',100,false),
 ('tabletop_vase','tabletop','卓上の花瓶',50,false),
 ('background_dusk','background','夕暮れの丘',150,false);

create or replace function public.ge_sync_frames() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.snapshot := jsonb_set(new.snapshot,'{shopState}',(
    select jsonb_build_object('owned',coalesce(jsonb_agg(frame_id order by frame_id),'[]'::jsonb),
      'equipped',max(frame_id) filter(where equipped and slot='frame'),
      'slots',coalesce(jsonb_object_agg(slot,frame_id) filter(where equipped),'{}'::jsonb))
    from public.owned_frames where owner_id=new.user_id));
  return new;
end$$;
create function public.shop_catalog() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('userId',g.owner_id,'balance',g.net_coin,'level',g.level,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'slot',f.slot,'released',f.released,'title',f.title,'price',f.price,'level',f.min_level,
      'starts',f.starts_at,'ends',f.ends_at,
      'selling',f.released and (f.starts_at is null or now()>=f.starts_at) and (f.ends_at is null or now()<f.ends_at),
      'owned',o.frame_id is not null,'equipped',coalesce(o.equipped,false)) order by (f.slot='frame') desc,f.price,f.id)
      from public.shop_frames f left join public.owned_frames o on o.frame_id=f.id and o.owner_id=g.owner_id),
      '[]'::jsonb))
  from public.user_growth g where g.owner_id=auth.uid()
$$;

create or replace function public.profile_shop() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('userId',g.owner_id,'balance',g.net_coin,'level',g.level,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'title',f.title,'price',f.price,'level',f.min_level,
      'starts',f.starts_at,'ends',f.ends_at,
      'selling',f.released and (f.starts_at is null or now()>=f.starts_at) and (f.ends_at is null or now()<f.ends_at),
      'owned',o.frame_id is not null,'equipped',coalesce(o.equipped,false)) order by f.price,f.id)
      from public.shop_frames f left join public.owned_frames o on o.frame_id=f.id and o.owner_id=g.owner_id where f.slot='frame'),
      '[]'::jsonb))
  from public.user_growth g where g.owner_id=auth.uid()
$$;

create function public.change_shop_item(actor_id uuid, expected_revision bigint,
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
      if not f.released then raise exception 'DISPLAY_ONLY'; end if;
      stamp:=clock_timestamp();
      if quoted_price is distinct from f.price then raise exception 'PRICE_CHANGED'; end if;
      if stamp<f.starts_at or stamp>=f.ends_at then raise exception 'NOT_ON_SALE'; end if;
      if g.level<f.min_level then raise exception 'LEVEL_REQUIRED'; end if;
      if g.net_coin<f.price then raise exception 'INSUFFICIENT'; end if;
      insert into public.owned_frames(owner_id,frame_id,paid,slot) values(actor,item,f.price,f.slot);
      insert into public.coin_transactions(owner_id,operation_key,amount)
        values(actor,'shop:'||item,-f.price);
      update public.user_growth set net_coin=net_coin-f.price where owner_id=actor;
      a.snapshot:=jsonb_set(a.snapshot,'{expLogs}',jsonb_build_array(jsonb_build_object(
        'id',gen_random_uuid(),'userId',actor,'sourceType','purchase','sourceId',item,
        'expDelta',0,'coinDelta',-f.price,'note','購入 · '||f.title,'createdAt',stamp))
        ||(a.snapshot->'expLogs'));
    else
      update public.owned_frames set equipped=false where owner_id=actor and slot=f.slot and equipped;
      if intent='equip' then
        update public.owned_frames set equipped=true where owner_id=actor and frame_id=item;
      end if;
    end if;
    -- P3 triggers refresh the versioned balance and conditions in this transaction.
    update public.account_state set snapshot=a.snapshot,revision=revision+1 where user_id=actor returning * into a;
  end if;
  return jsonb_build_object('revision',a.revision,'snapshot',a.snapshot,'shop',public.shop_catalog());
end$$;

-- Keep pre-005 clients restricted to the frame catalog.
create or replace function public.change_profile_frame(actor_id uuid, expected_revision bigint,
  intent text, item text, quoted_price integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if item !~ '^frame_' then raise insufficient_privilege; end if;
  result:=public.change_shop_item(actor_id,expected_revision,intent,item,quoted_price);
  return jsonb_set(result,'{shop}',public.profile_shop());
end$$;
revoke all on function public.shop_catalog(), public.change_shop_item(uuid,bigint,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.shop_catalog(), public.change_shop_item(uuid,bigint,text,text,integer)
  to authenticated;
commit;
