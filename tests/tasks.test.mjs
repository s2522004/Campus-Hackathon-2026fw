import test from "node:test";
import assert from "node:assert/strict";
import { createAvatarDemoSnapshot, toggleTaskCompletionInSnapshot as toggle } from "../out/tests/lib/storage/localRepository.js";
import { calculateLevelProgress as progress } from "../out/tests/domain/progression/rules.js";
import { isTaskForToday, isTaskCompletedInCurrentPeriod as completed } from "../out/tests/domain/tasks/schedule.js";

process.env.TZ = "Asia/Tokyo";

test("旧レベル計算のEXP境界と取り消しを確認する", () => {
  let state = createAvatarDemoSnapshot();
  const totals = [20, 35, 65, 160, 430, 700, 1020, 1340, 1660, 1980];
  const stages = [1, 1, 1, 2, 2, 3, 3, 3, 3, 4];
  function check(index) {
    assert.equal(state.profile.totalExp, totals[index]);
    assert.equal(progress(state.profile.totalExp).currentStage.stageNumber, stages[index]);
    assert.equal(state.taskLogs.length, index);
  }
  check(0);
  for (const [i, task] of state.tasks.entries()) {
    state = toggle(state, task.id).nextSnapshot;
    check(i + 1);
  }
  for (let i = state.tasks.length - 1; i >= 0; i--) {
    state = toggle(state, state.tasks[i].id).nextSnapshot;
    check(i);
  }
  assert.equal(state.expLogs.reduce((sum, log) => sum + log.expDelta, 0), 0);
});

test("日曜の早朝に完了したタスクの表示と月曜の更新", () => {
  for (const frequencyType of ["once", "deadline", "daily", "weekly"]) {
    const state = createAvatarDemoSnapshot();
    const task = state.tasks[0];
    task.frequencyType = frequencyType;
    const today = new Date("2026-12-20T00:10:00+09:00");
    const tomorrow = new Date("2026-12-21T00:00:00+09:00");
    const { taskLogs } = toggle(state, task.id, today).nextSnapshot;
    assert.ok(isTaskForToday(task, taskLogs, today));
    assert.ok(completed(task, taskLogs, today));
    const repeats = ["daily", "weekly"].includes(frequencyType);
    assert.equal(completed(task, taskLogs, tomorrow), !repeats);
    assert.equal(isTaskForToday(task, taskLogs, tomorrow), repeats);
  }
});

test("報酬変更後も元の獲得額だけを戻し、達成済み目標への加算を防ぐ", () => {
  const state = createAvatarDemoSnapshot();
  const id = state.tasks[0].id;
  const done = toggle(state, id).nextSnapshot;
  done.tasks[0].expReward = 500;
  const undone = toggle(done, id).nextSnapshot;
  assert.equal(undone.profile.totalExp, 20);
  undone.goals[0].status = "completed";
  assert.equal(toggle(undone, id).nextSnapshot, undone);
});

test("タスクと画像を分離移行し、新しい保存を優先する", async (t) => {
  const old = "goal_evolution_avatar_v1";
  const key = "goal_evolution_avatar_tasks_v2";
  const storage = new Map();
  const initial = JSON.stringify(createAvatarDemoSnapshot());
  const picture = JSON.stringify({ version: 1, images: {}, referencePhoto: "demo" });
  // Run the compiled repository in isolation with demo flags, without browser storage.
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const path = require.resolve("../out/tests/lib/storage/localRepository.js");
  t.mock.method(globalThis, "fetch", () => { throw Error("unexpected network"); });
  const env = process.env;
  const original = require.cache[path];
  t.after(() => {
    process.env = env;
    delete globalThis.window;
    require.cache[path] = original;
  });
  process.env = { ...env, NODE_ENV: "development", NEXT_PUBLIC_AVATAR_DEMO: "1" };
  globalThis.window = { localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) } };
  delete require.cache[path];
  const repo = require(path);
  storage.set(old, initial);
  assert.deepEqual(repo.loadSnapshot(), JSON.parse(initial));
  assert.equal(storage.get(key), initial);
  const fresh = repo.resetSnapshot();
  assert.equal(storage.get(old), initial);
  assert.deepEqual(repo.loadSnapshot(), fresh);
  storage.delete(key);
  storage.set(old, picture);
  assert.equal(repo.loadSnapshot().tasks.length, 9);
  repo.resetSnapshot();
  assert.equal(storage.get(old), picture);
});

import { applyApprovedGoalPlan } from "../out/tests/lib/storage/localRepository.js";
import { orderedGoals, changeMilestone } from "../out/tests/domain/goals/management.js";

test("手動登録と旧目標の優先順、アーカイブと削除の分離", () => {
  const state = createAvatarDemoSnapshot();
  const { createdGoal: goal, nextSnapshot } = applyApprovedGoalPlan(state, {
    title: " 発表 ", category: "other", description: "", deadline: null,
    priority: "high", criterion: " 5分話す ", tasks: [], milestones: [],
  });
  assert.equal(goal.title, "発表");
  assert.equal(goal.criterion, "5分話す");
  assert.equal(goal.aiContext, undefined);
  assert.equal(nextSnapshot.tasks.length, state.tasks.length);
  assert.deepEqual(nextSnapshot.profile, state.profile);
  const old = { status: "active" };
  const low = { ...old, priority: "low" };
  const archived = { status: "archived" };
  const list = [low, old, archived, goal, { ...archived, deletedAt: "2026-12-17" }];
  assert.deepEqual(orderedGoals(list), [goal, old, low]);
  assert.deepEqual(orderedGoals(list, true), [archived]);
});

test("中間目標を変更・達成・削除してもタスクと履歴は残る", () => {
  const state = createAvatarDemoSnapshot();
  const task = state.tasks[0];
  const id = "test-ms";
  const save = { type: "save", id, title: "準備", targetDate: null };
  const first = changeMilestone(state, task.goalId, save);
  const edited = changeMilestone(first, task.goalId, { ...save, title: "練習" });
  assert.equal(edited.milestones.find(m => m.id === id).title, "練習");
  const done = changeMilestone(edited, task.goalId, { type: "toggle", id });
  assert.equal(done.milestones.find(m => m.id === id).status, "completed");
  const logged = toggle({ ...done, tasks: [{ ...task, milestoneId: id }] }, task.id).nextSnapshot;
  assert.equal(logged.goals.find(g => g.id === task.goalId).status, "active");
  const remove = { type: "remove", id };
  assert.equal(changeMilestone(logged, "other", remove), logged);
  const result = changeMilestone(logged, task.goalId, remove);
  assert.deepEqual(result.milestones, state.milestones);
  assert.deepEqual(result.tasks, [{ ...task, milestoneId: null }]);
  assert.equal(result.taskLogs.length, 1);
  assert.equal(result.taskLogs, logged.taskLogs);
  assert.equal(result.expLogs, logged.expLogs);
});

test("停止・達成・保管中はタスクを完了できない", () => {
  for (const status of ["paused", "completed", "archived"]) {
    const state = createAvatarDemoSnapshot();
    state.goals = state.goals.map(g => ({ ...g, status }));
    assert.equal(toggle(state, state.tasks[0].id).nextSnapshot, state);
  }
});
