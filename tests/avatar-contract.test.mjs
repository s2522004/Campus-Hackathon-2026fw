import { growthLevel } from "../out/tests/domain/progression/rules.js";
import test from "node:test";
import assert from "node:assert/strict";
import { completionFixtures, scenes, initialGrowth } from "../out/tests/lib/mock/avatarFixtures.js";
import { growthSchema, eventSchema, createAvatarReceiver } from "../out/tests/types/avatar-contract.js";
import { resolveAnimation } from "../out/tests/domain/avatar/animationCatalog.js";

test("全モックの型、成長状態、イベント版を検証する", () => {
  for (const { growth, events } of Object.values(scenes)) {
    growthSchema.parse(growth);
    for (const [key, expected] of Object.entries(growthLevel(growth.totalExp))) {
      assert.equal(growth[key], expected, key);
    }
    for (const event of events) {
      eventSchema.parse(event);
      assert.equal(event.stateVersion, growth.stateVersion);
    }
  }
  for (const patch of [{ contractVersion: 2 }, { coinDebt: 5 }, { equippedItemIds: ["unknown"] },
    { conditions: { ...initialGrowth.conditions, hygiene: 101 } }, { level: 100 }]) {
    assert.equal(growthSchema.safeParse({ ...initialGrowth, ...patch }).success, false);
  }
});

test("AV-01 レベル到達と最終目標の本体進化を区別する", () => {
  assert.deepEqual(scenes.level.growth.unlockedEvolutionIds, []);
  assert.equal(scenes.goal.growth.completedGoalCount, 1);
  assert.equal(scenes.goal.events[0].animationId, "goal_evolution");
  assert.throws(() => eventSchema.parse({ ...scenes.level.events[0], animationId: "goal_evolution" }));
});

test("AV-03 未知のIDは送信不可。未対応クリップは汎用、待機、静止表示の順", () => {
  assert.throws(() => eventSchema.parse({ ...scenes.task.events[0], animationId: "unknown" }));
  assert.equal(resolveAnimation("unknown", new Set(["celebrate"])), "celebrate");
  assert.equal(resolveAnimation("study", new Set(["study", "idle"]), false), "idle");
  assert.equal(resolveAnimation("study", new Set()), null);
});

test("AV-04 完了・取消、再送、順序逆転、異なる利用者と版の混在", () => {
  const { complete, undo } = completionFixtures;
  const receive = createAvatarReceiver(initialGrowth.userId);
  assert.throws(() => receive({ ...complete, growth: { ...complete.growth, userId: "other" } }));
  assert.throws(() => receive({ ...complete, events: undo.events }));
  assert.equal(receive({ ...complete, events: [...complete.events, ...complete.events] }).events.length, 1);
  assert.equal(receive(complete), null);
  const result = receive(undo);
  assert.equal(result.events[0].type, "STATE_RESTORED");
  assert.equal(result.growth.totalExp, 0);
  assert.equal(receive(complete), null);
  assert.equal(createAvatarReceiver(initialGrowth.userId, undo.growth.stateVersion)(undo), null);
});

import { avatarGrowth } from "../out/tests/domain/avatar/growth.js";

test("初回保存の集計を信用せず、更新後は同じ版の残高・日次連続・状態だけを返す", () => {
  assert.equal(avatarGrowth("u", 0, null, 100).level, 1);
  const state = {
    profile: { id: "u", totalExp: 200 }, taskLogs: [{}],
    goals: [{ status: "completed" }, { status: "archived", archivedFrom: "completed" },
      { status: "completed", deletedAt: "past" }],
    streakState: { netCoin: -4, records: [
      { scope: "user", unit: "week", current: 9 }, { scope: "user", unit: "day", current: 3 }] },
    conditionState: { conditions: { ...initialGrowth.conditions, vitality: 45 }, goalConditions: { a: 70 } },
  };
  assert.equal(avatarGrowth("u", 1, state, 100).coins, 100);
  const g = avatarGrowth("u", 2, state, 100);
  const shop = avatarGrowth("u", 3, {...state,shopState:{owned:["frame_mint","frame_night"],equipped:"frame_night"}},100);
  assert.deepEqual(shop.unlockedItemIds,["frame_mint","frame_night"]);
  assert.deepEqual(shop.equippedItemIds,["frame_night"]);
  const slots = {frame:"frame_mint",outfit:"outfit_starry_hoodie",tabletop:"tabletop_vase",background:"background_dusk"};
  const dressed = avatarGrowth("u",4,{...state,shopState:{owned:Object.values(slots),equipped:slots.frame,slots}},100);
  assert.deepEqual(dressed.equippedItemIds,Object.values(slots));
  assert.deepEqual([g.stateVersion,g.level,g.completedTaskCount,g.completedGoalCount,g.currentStreak,
    g.coins,g.coinDebt,g.conditions.vitality,g.goalConditions.a], [2,2,1,2,3,0,4,45,70]);
  assert.throws(() => avatarGrowth("other", 2, state, 100));
  assert.throws(() => avatarGrowth("u", 2, { ...state, conditionState: undefined }, 100));
});

import { createAvatarStream } from "../out/tests/domain/avatar/updates.js";

test("保存後の演出は同じ版で一度だけ。再購読、取消、別端末の更新、描画失敗を分離", () => {
  const at = "2026-12-18T10:00:00.123456+00:00";
  const start = {
    profile: { id: "u", totalExp: 190 }, taskLogs: [], expLogs: [],
    goals: [{ id: "g", status: "active" }],
    streakState: { netCoin: 100, records: [] },
    conditionState: { conditions: initialGrowth.conditions, goalConditions: { g: 70 } },
  };
  const stream = createAvatarStream("u", 2, start, 100);
  const received = [];
  stream.subscribe(() => { throw Error("renderer"); });
  const stop = stream.subscribe(v => received.push(v));
  const command = { taskId: "t", key: "once", operationId: "a", action: "complete" };
  const entry = { sourceType: "task_complete", operationId: "a", sourceId: "t", periodKey: "once",
    createdAt: at, expDelta: 20, coinDelta: 2 };
  const done = { ...start, profile: { id: "u", totalExp: 240 },
    taskLogs: [{ taskId: "t", periodKey: "once", id: "log", completedAt: at }],
    conditionState: { ...start.conditionState, goalConditions: { g: 80 } },
    expLogs: [{ sourceType: "bonus", sourceId: '["user", "all", "day", 100]', hundredDays: true,
      createdAt: at, expDelta: 30, coinDelta: 3 }, entry] };
  stream.commit(3, done, command);
  stream.commit(3, done, command);
  assert.equal(received.length, 2);
  const result = createAvatarReceiver("u", 2)(received[1]);
  assert.deepEqual(result.events.map(e => e.type),
    ["TASK_COMPLETED","LEVEL_UP","STREAK_ACHIEVED","CONDITION_CHANGED"]);
  assert.equal(result.events[2].animationId, "streak_100");
  const undo = { ...start, expLogs: [{ ...entry, operationId: "b", sourceType: "adjustment",
    expDelta: -20 }, ...done.expLogs] };
  stream.commit(4, undo, { ...command, action: "undo", operationId: "b", logId: "log" });
  assert.deepEqual(received[2].events.map(e => e.type), ["STATE_RESTORED","CONDITION_CHANGED"]);
  assert.equal(received[2].occurrence.status, "pending");
  const goal = { ...undo, goals: [{ id: "g", status: "completed" }] };
  stream.commit(5, goal);
  assert.equal(received[3].events[0].animationId, "goal_evolution");
  stream.commit(6, goal);
  assert.deepEqual(received[4].events, []);
  stream.commit(7, { ...goal, profile: { id: "other" } });
  stream.commit(8, done, command);
  assert.deepEqual(received[5].events, []);
  stop();
  stream.commit(9, undo);
  assert.equal(received.length, 6);
  stream.subscribe(v => received.push(v));
  assert.equal(received[6].growth.stateVersion, 9);
  assert.deepEqual(received[6].events, []);
});

import { createDemoStream, demoScenes } from "../out/tests/lib/mock/avatarDemoStream.js";

test("アバター専用デモは全例を配信し、再購読では状態だけを同期する", () => {
  const stream = createDemoStream();
  const received = [];
  const stop = stream.subscribe(value => received.push(value));
  assert.deepEqual(received[0].events, []);
  for (const name of Object.keys(demoScenes)) {
    stream.play(name);
    assert.equal(received.at(-1), demoScenes[name]);
  }
  stop();
  const size = received.length;
  stream.play("level");
  assert.equal(received.length, size);
  stream.subscribe(value => received.push(value));
  assert.equal(received.at(-1).growth.level, 2);
  assert.deepEqual(received.at(-1).events, []);
});

import { purchaseBlock } from "../out/tests/domain/shop.js";

test("ショップの表示判定は残高・レベル・販売期間・所有を区別", () => {
  const shop = {balance:30,level:1};
  const item = {price:30,level:1,selling:true};
  assert.equal(purchaseBlock(shop,item),"");
  assert.match(purchaseBlock(shop,{...item,released:false}),/見本/);
  assert.match(purchaseBlock({...shop,balance:-5},item),/35 Coin/);
  assert.match(purchaseBlock(shop,{...item,level:2}),/Lv.2/);
  assert.match(purchaseBlock(shop,{...item,selling:false}),/期間外/);
  assert.match(purchaseBlock(shop,{...item,owned:true,selling:false}),/購入済み/);
});

import { purchaseHistory } from "../out/tests/domain/shop.js";

test("購入履歴は本人の支出だけを購入日時順に表示し、台帳の順序を変更しない", () => {
  const first = {userId:"u",sourceType:"purchase",coinDelta:-30,createdAt:"2026-12-18T00:00:00Z"};
  const last = {...first,coinDelta:-60,createdAt:"2026-12-18T10:00:00+09:00"};
  const expLogs = Object.freeze([first,{...first,userId:"other"},{...first,sourceType:"adjustment"},
    {...first,coinDelta:10},{...first,createdAt:"invalid"},last]);
  assert.deepEqual(purchaseHistory({profile:{id:"u"},expLogs}),[last,first]);
  assert.deepEqual(purchaseHistory({profile:{id:"u"},expLogs:[]}),[]);
});

import { albumPath, albumPhoto, captureDetails } from "../out/tests/domain/avatar/album.js";

test("記念写真は撮影時の状態を保持し、元写真・生成指示・無関係の目標を含めない", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const state = {profile:{id,totalExp:200,displayName:"private"},referencePhoto:"private",prompt:"private",
    goals:[{id:"g",title:"読書",status:"completed",userId:id},
      {id:"other",title:"private",userId:"other",status:"completed"},{id:"active",status:"active",userId:id}],
    shopState:{slots:{frame:"frame_mint"}},conditionState:{conditions:{...initialGrowth.conditions}},
    partner:{speciesId:"cat",personalityId:"relaxed",name:"ミケ"}};
  const stage = {id:"seedling",stageNumber:1,name:"新人"};
  const raw = {...captureDetails(state,stage,2,"g"),id,version:1,image:"data:image/webp;base64,AAAA",
    capturedAt:"2026-12-19T12:00:00.000Z",kind:"顔",comment:"記念"};
  const photo = albumPhoto.parse(raw);
  state.goals[0].title = "変更";
  state.partner.name = "変更";
  state.conditionState.conditions.overall = 0;
  state.shopState.slots.frame = "frame_night";
  assert.equal(photo.goal.title,"読書");
  assert.equal(photo.partner.name,"ミケ");
  assert.equal(photo.conditions.overall,100);
  assert.deepEqual(photo.equipment,["frame_mint"]);
  assert.doesNotMatch(JSON.stringify(photo),/private/);
  for (const key of ["active","other","missing"]) assert.throws(() => captureDetails(state,stage,2,key));
  for (const extra of [{image:"https://example.invalid"},{image:"data:image/svg+xml;base64,AAAA"},
    {referencePhoto:"private"},{comment:"あ".repeat(201)}]) assert.equal(albumPhoto.safeParse({...raw,...extra}).success,false);
  assert.equal(albumPath(id,id),id+"/"+id+".json");
  assert.throws(() => albumPath(id,"../x"));
});
