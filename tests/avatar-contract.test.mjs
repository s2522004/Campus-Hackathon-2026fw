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
