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

// アバター側：予定を詰め込みすぎたときの「疲れ」（src/domain/avatar/fatigue.ts）
const { getAvatarFatigue, getTiredCheers, AVATAR_FATIGUE_RULES } = await import("../out/tests/domain/avatar/fatigue.js");

test("7日間の予定が1日平均120分以上、または8件以上なら疲れる", () => {
  assert.equal(AVATAR_FATIGUE_RULES.days, 7);
  assert.equal(getAvatarFatigue({ minutes: 0, slots: 0 }).tired, false);
  // 時間：1日119分は元気、120分で疲れる
  assert.equal(getAvatarFatigue({ minutes: 119 * 7, slots: 7 }).tired, false);
  const byMinutes = getAvatarFatigue({ minutes: 120 * 7, slots: 7 });
  assert.deepEqual([byMinutes.tired, byMinutes.reason, byMinutes.dailyMinutes], [true, "minutes", 120]);
  // 件数：時間未設定でも件数で疲れる（1日7.9件は元気、8件で疲れる）
  assert.equal(getAvatarFatigue({ minutes: 0, slots: 55 }).tired, false);
  const byTasks = getAvatarFatigue({ minutes: 0, slots: 56 });
  assert.deepEqual([byTasks.tired, byTasks.reason, byTasks.dailyTasks], [true, "tasks", 8]);
  // おかしな値でも疲れない（落ちない）
  assert.equal(getAvatarFatigue({ minutes: Number.NaN, slots: -5 }).tired, false);
});

test("疲れたときのひとことは、理由に合った量を伝えて相談をすすめる", () => {
  const [first, , last] = getTiredCheers(getAvatarFatigue({ minutes: 150 * 7, slots: 10 }));
  assert.match(first, /1日あたり約150分/);
  assert.match(getTiredCheers(getAvatarFatigue({ minutes: 0, slots: 63 }))[0], /1日あたり約9件/);
  assert.match(last, /相談/);
});

test("基準を超えていないのに疲れた様子を出すとき（開発用の確認）は、量を言わない", () => {
  const forced = { ...getAvatarFatigue({ minutes: 0, slots: 2 }), tired: true, reason: "minutes" };
  assert.doesNotMatch(getTiredCheers(forced)[0], /1日あたり/);
});
