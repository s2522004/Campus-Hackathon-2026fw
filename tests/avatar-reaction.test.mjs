// アバター側：連携で届いたイベントへの反応（src/domain/avatar/linkedReaction.ts）
import test from "node:test";
import assert from "node:assert/strict";
import { scenes, completionFixtures } from "../out/tests/lib/mock/avatarFixtures.js";
import { pickMainEvent, isCelebration, resolveReactionAnimation, getLinkedCheer, clutterFromCleanliness }
  from "../out/tests/domain/avatar/linkedReaction.js";

test("1回の保存で複数届いたときは、いちばん大きいイベント1つに反応する", () => {
  const at = (type, extra = {}) => ({ type, eventId: type, stateVersion: 1, occurredAt: "2026-12-18T00:00:00+09:00", ...extra });
  assert.equal(pickMainEvent([at("CONDITION_CHANGED"), at("TASK_COMPLETED"), at("LEVEL_UP")]).type, "LEVEL_UP");
  assert.equal(pickMainEvent([at("TASK_COMPLETED"), at("STREAK_ACHIEVED")]).type, "STREAK_ACHIEVED");
  assert.equal(pickMainEvent([at("LEVEL_UP"), at("GOAL_COMPLETED")]).type, "GOAL_COMPLETED");
  assert.equal(pickMainEvent([]), null);
});

test("取り消しとコンディションの変化だけでは跳ねない", () => {
  assert.equal(isCelebration(scenes.task.events[0]), true);
  assert.equal(isCelebration(scenes.undo.events[0]), false);
  assert.equal(isCelebration(scenes.low.events[0]), false);
});

test("まだない動きは「喜ぶ」で代える", () => {
  assert.equal(resolveReactionAnimation(scenes.brush.events[0]), "celebrate");
  assert.equal(resolveReactionAnimation(scenes.missingClip.events[0]), "celebrate");
  assert.equal(resolveReactionAnimation(scenes.undo.events[0]), "idle");
});

test("すべてのサンプルでひとことが出る（報酬は届いた値をそのまま使う）", () => {
  for (const { growth, events } of [...Object.values(scenes), ...Object.values(completionFixtures)]) {
    for (const event of events) assert.ok(getLinkedCheer(event, growth).length > 0, event.type);
  }
  assert.match(getLinkedCheer(scenes.brush.events[0], scenes.brush.growth), /\+30 EXP \/ \+3 Coin/);
  assert.match(getLinkedCheer(scenes.streak.events[0], scenes.streak.growth), /100日連続/);
  assert.match(getLinkedCheer(scenes.level.events[0], scenes.level.growth), /Lv\.2/);
});

test("部屋の綺麗さから散らかりの数を決める（仕様書の4段階）", () => {
  assert.equal(clutterFromCleanliness(100), 0);
  assert.equal(clutterFromCleanliness(80), 0);
  assert.equal(clutterFromCleanliness(79), 2);
  assert.equal(clutterFromCleanliness(35), 4);
  assert.equal(clutterFromCleanliness(25), 5);
  assert.equal(clutterFromCleanliness(0), 5);
});
