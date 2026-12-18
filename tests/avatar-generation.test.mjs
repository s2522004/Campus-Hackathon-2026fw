// アバター画像生成の回数制限（src/lib/ai/avatarImage/rateLimit.ts）
import test from "node:test";
import assert from "node:assert/strict";
import { getAvatarDailyLimit, getRemainingGenerations, releaseGeneration, reserveGeneration }
  from "../out/tests/lib/ai/avatarImage/rateLimit.js";

const morning = new Date("2026-12-18T01:00:00Z"); // 日本時間 10:00
const night = new Date("2026-12-18T14:00:00Z"); // 日本時間 23:00（まだ同じ日）
const nextMorning = new Date("2026-12-19T00:30:00Z"); // 日本時間 翌9:30（無料枠と同じく切り替わる）

test("上限までは作れて、上限に達したら作れない", () => {
  const limit = getAvatarDailyLimit();
  for (let i = 0; i < limit; i++) assert.equal(reserveGeneration("user-a", morning), true);
  assert.equal(reserveGeneration("user-a", night), false);
  assert.equal(getRemainingGenerations("user-a", night).remaining, 0);
});

test("回数は人ごとに数える", () => {
  assert.equal(getRemainingGenerations("user-b", morning).remaining, getAvatarDailyLimit());
});

test("失敗した回は数えない（release で戻る）", () => {
  reserveGeneration("user-c", morning);
  reserveGeneration("user-c", morning);
  releaseGeneration("user-c", morning);
  assert.equal(getRemainingGenerations("user-c", morning).remaining, getAvatarDailyLimit() - 1);
});

test("日本時間の朝9時（UTC の日付が変わる）で数え直す", () => {
  assert.equal(getRemainingGenerations("user-a", nextMorning).remaining, getAvatarDailyLimit());
});

test("上限は AVATAR_DAILY_LIMIT で変えられる。おかしな値なら既定の20回", () => {
  const before = process.env.AVATAR_DAILY_LIMIT;
  process.env.AVATAR_DAILY_LIMIT = "5";
  assert.equal(getAvatarDailyLimit(), 5);
  process.env.AVATAR_DAILY_LIMIT = "abc";
  assert.equal(getAvatarDailyLimit(), 20);
  if (before === undefined) delete process.env.AVATAR_DAILY_LIMIT;
  else process.env.AVATAR_DAILY_LIMIT = before;
});
