-- Disposable PostgreSQL only, after tests/p3-rewards.sql and migrations 002..004.
\set ON_ERROR_STOP on
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
update public.shop_frames set ends_at=now() where id='frame_sunset';
set local role authenticated;
do $$
declare u uuid:=auth.uid(); r jsonb;
begin
  begin update public.owned_frames set equipped=true; raise exception 'write exposed';
    exception when insufficient_privilege then null; end;
  begin perform public.change_profile_frame(gen_random_uuid(),1,'buy','frame_mint',30); raise exception 'wrong user';
    exception when insufficient_privilege then null; end;
  begin perform public.change_profile_frame(u,1,'equip','frame_mint',30); raise exception 'unowned';
    exception when raise_exception then if sqlerrm<>'NOT_OWNED' then raise; end if; end;
  begin perform public.change_profile_frame(u,1,'buy','frame_mint',1); raise exception 'bad price';
    exception when raise_exception then if sqlerrm<>'PRICE_CHANGED' then raise; end if; end;
  begin perform public.change_profile_frame(u,1,'buy','frame_night',100); raise exception 'level';
    exception when raise_exception then if sqlerrm<>'LEVEL_REQUIRED' then raise; end if; end;
  begin perform public.change_profile_frame(u,1,'buy','frame_sunset',60); raise exception 'expired';
    exception when raise_exception then if sqlerrm<>'NOT_ON_SALE' then raise; end if; end;
  r:=public.change_profile_frame(u,1,'buy','frame_mint',30);
  if r#>>'{snapshot,expLogs,0,coinDelta}' is distinct from '-30' or r#>>'{shop,balance}' is distinct from '70' or r#>>'{snapshot,streakState,netCoin}' is distinct from '70'
    or r<>public.change_profile_frame(u,1,'buy','frame_mint',30) then raise exception 'duplicate %',r; end if;
  update public.account_state set revision=3,snapshot=jsonb_set(snapshot,'{shopState}','{"owned":["frame_night"]}')
    where user_id=u returning snapshot into r;
  if r#>'{shopState,owned}' is distinct from '["frame_mint"]'::jsonb then raise exception 'client ownership'; end if;
end$$;
reset role;
update public.shop_frames set ends_at=now() where id='frame_mint';
update public.shop_frames set starts_at=now(),ends_at=null where id='frame_sunset';
set local role authenticated;
do $$
declare u uuid:=auth.uid(); r jsonb;
begin
  r:=public.change_profile_frame(u,3,'equip','frame_mint',30);
  if r#>>'{snapshot,shopState,equipped}' is distinct from 'frame_mint' then raise exception 'expired ownership'; end if;
  r:=public.change_profile_frame(u,4,'buy','frame_sunset',60);
  r:=public.change_profile_frame(u,5,'equip','frame_sunset',60);
  if r#>>'{shop,balance}' is distinct from '10' or r#>>'{snapshot,shopState,equipped}' is distinct from 'frame_sunset'
    or (select sum(amount) from public.coin_transactions)<>10 then raise exception 'swap'; end if;
  r:=public.change_profile_frame(u,6,'remove','frame_sunset',60);
  if r#>'{snapshot,shopState,equipped}' is distinct from 'null'::jsonb then raise exception 'remove'; end if;
end$$;
set local test.uid='22222222-2222-2222-2222-222222222222';
do $$begin
  if public.profile_shop()->'items' @> '[{"owned":true}]'::jsonb then raise exception 'owner leak'; end if;
end$$;
rollback;

begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
update public.shop_frames set price=110 where id='frame_mint';
do $$begin
  begin perform public.change_profile_frame(auth.uid(),1,'buy','frame_mint',110); raise exception 'overspent';
    exception when raise_exception then if sqlerrm<>'INSUFFICIENT' then raise; end if; end;
end$$;
rollback;

-- A level reward funds a purchase. Undo creates debt, without confiscation.
begin;
set local test.uid='11111111-1111-1111-1111-111111111111';
update public.shop_frames set price=110 where id='frame_night';
set local role authenticated;
do $$
declare d date:=(now() at time zone 'Asia/Tokyo')::date; r jsonb; log_id text;
  cmd jsonb:=jsonb_build_object('taskId','old','key',d,'day',d,'timeZone','Asia/Tokyo',
    'action','complete','revision',1,'operationId','shop-level');
begin
  r:=public.record_task_reward(cmd);
  log_id:=r#>>'{snapshot,taskLogs,0,id}';
  perform public.change_profile_frame(auth.uid(),2,'buy','frame_night',110);
  r:=public.record_task_reward(cmd||jsonb_build_object('action','undo','revision',3,
    'operationId','shop-undo','logId',log_id));
  if r->>'netCoin' is distinct from '-10' then raise exception 'debt %',r->>'netCoin'; end if;
  r:=public.change_profile_frame(auth.uid(),4,'equip','frame_night',110);
  if r#>>'{snapshot,shopState,equipped}' is distinct from 'frame_night' then raise exception 'lost purchase'; end if;
end$$;
rollback;
