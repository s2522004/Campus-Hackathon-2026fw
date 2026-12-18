-- Disposable PostgreSQL only. Run after the P5-A fixture and migration 005.
\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
set local role authenticated;
do $$
declare u uuid:=auth.uid(); catalog jsonb:=public.shop_catalog();
begin
  if jsonb_array_length(catalog->'items')<>6 or jsonb_array_length(public.profile_shop()->'items')<>3
    or (select count(*) from jsonb_array_elements(catalog->'items') i
      where i->>'released'='false' and i->>'selling'='false')<>3 then raise exception 'catalog'; end if;
  begin perform public.change_shop_item(u,1,'buy','tabletop_vase',50); raise exception 'premature sale';
    exception when raise_exception then if sqlerrm<>'DISPLAY_ONLY' then raise; end if; end;
  begin perform public.change_profile_frame(u,1,'buy','tabletop_vase',50); raise exception 'old RPC bypass';
    exception when insufficient_privilege then null; end;
  if (public.shop_catalog()->>'balance')::int<>100 then raise exception 'charged'; end if;
end$$;
reset role;
update public.shop_frames set released=true where id='tabletop_vase';
do $$begin
  if (select count(*) from public.shop_frames where released and slot<>'frame')<>1 then raise exception 'release'; end if;
end$$;
update public.shop_frames set released=true;
insert into public.coin_transactions(owner_id,operation_key,amount) values(auth.uid(),'fixture',400);
update public.user_growth set net_coin=500 where owner_id=auth.uid();
set local role authenticated;
do $$
declare u uuid:=auth.uid(); r jsonb; n int:=1; f record;
begin
  for f in select * from jsonb_to_recordset(public.shop_catalog()->'items') as x(id text,price int)
      where id in ('frame_mint','outfit_starry_hoodie','tabletop_vase','background_dusk') loop
    r:=public.change_shop_item(u,n,'buy',f.id,f.price);
    if r<>public.change_shop_item(u,n,'buy',f.id,f.price) then raise exception 'twice'; end if;
    r:=public.change_shop_item(u,n+1,'equip',f.id,f.price);
    n:=n+2;
  end loop;
  if r#>>'{shop,balance}' is distinct from '170' or r#>'{snapshot,shopState,slots}' is distinct from
    '{"frame":"frame_mint","outfit":"outfit_starry_hoodie","tabletop":"tabletop_vase","background":"background_dusk"}'::jsonb
    then raise exception 'slots'; end if;
  perform public.change_profile_frame(u,n,'buy','frame_sunset',60);
  r:=public.change_profile_frame(u,n+1,'equip','frame_sunset',60);
  if r#>>'{snapshot,shopState,equipped}' is distinct from 'frame_sunset' then raise exception 'legacy'; end if;
  r:=public.change_shop_item(u,n+2,'remove','tabletop_vase',50);
  if r#>'{snapshot,shopState,slots}' is distinct from
    '{"frame":"frame_sunset","outfit":"outfit_starry_hoodie","background":"background_dusk"}'::jsonb
    or (select sum(amount) from public.coin_transactions)<>110 then raise exception 'replace'; end if;
end$$;
rollback;
