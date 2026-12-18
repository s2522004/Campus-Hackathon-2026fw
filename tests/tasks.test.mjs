import test from "node:test";
import assert from "node:assert/strict";
import { createAvatarDemoSnapshot, toggleTaskCompletionInSnapshot as toggle } from "../out/tests/lib/storage/localRepository.js";
import { calculateLevelProgress as progress } from "../out/tests/domain/progression/rules.js";
import { isTaskForToday, isTaskCompletedInCurrentPeriod as completed } from "../out/tests/domain/tasks/schedule.js";

process.env.TZ = "Asia/Tokyo";

test("旧デモのEXPを維持して新レベル境界と取り消しを確認する", () => {
  let state = createAvatarDemoSnapshot();
  const totals = [20, 35, 65, 160, 430, 700, 1020, 1340, 1660, 1980];
  const stages = [1, 1, 1, 1, 1, 2, 2, 2, 3, 3];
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

import { scheduledSlots, slotProgress } from "../out/tests/domain/tasks/schedule.js";

function habitState(schedule, frequencyType = "daily") {
  const state = createAvatarDemoSnapshot();
  state.goals = [];
  state.tasks = [{ ...state.tasks[0], kind: "habit", goalId: null, milestoneId: null,
    frequencyType, schedule: { start: "2026-01-01", ...schedule } }];
  return state;
}

test("指定日が存在しない月は予定を作らず、うるう年の2月29日には作る", () => {
  const [task] = habitState({ monthDay: 31 }).tasks;
  const count = day => scheduledSlots(task, new Date(day + "T12:00:00")).length;
  assert.equal(count("2026-01-31"), 1);
  assert.equal(count("2026-02-28"), 0);
  assert.equal(count("2026-03-01"), 0);
  assert.equal(count("2026-04-30"), 0);
  task.schedule.monthDay = 29;
  assert.equal(count("2028-02-29"), 1);
});

test("曜日・間隔・期間両端と停止を判定する", () => {
  const [task] = habitState({ start: "2026-12-17", end: "2026-12-20", interval: 3 }).tasks;
  const check = day => isTaskForToday(task, [], new Date(2026, 11, day));
  assert.deepEqual([14,17,18,19,20,23].map(check), [false,true,false,false,true,false]);
  task.schedule = { start: "2026-01-01", weekdays: [0,4] };
  assert.deepEqual([17,18,20].map(check), [true,false,true]);
  task.isActive = false;
  assert.equal(check(17), false);
});

test("目標なしの習慣のみ許可し、朝夜を独立して記録する", () => {
  let state = habitState({ labels: ["朝","夜"] });
  const [task] = state.tasks;
  const date = new Date(2026,11,17);
  task.kind = "goal";
  assert.equal(toggle(state,task.id,date).nextSnapshot, state);
  task.kind = "habit";
  const [am, pm] = scheduledSlots(task,date);
  state = toggle(state,task.id,date,pm.key).nextSnapshot;
  assert.equal(state.taskLogs[0].slotLabel,"夜");
  assert.equal(slotProgress(state.tasks,state.taskLogs,date).done,1);
  assert.equal(completed(task,state.taskLogs,date),false);
  state = toggle(state,task.id,date,am.key).nextSnapshot;
  assert.equal(completed(task,state.taskLogs,date),true);
  assert.equal(completed(task,state.taskLogs,new Date(2026,11,18)),false);
});

test("週3枠は日曜まで共有、4枠目は拒否し月曜に更新", () => {
  let state = habitState({ weeklyCount: 3 }, "weekly");
  const [task] = state.tasks;
  const day = d => new Date(2026,11,d);
  const slots = scheduledSlots(task,day(17));
  assert.equal(slots.length,3);
  assert.deepEqual(slots,scheduledSlots(task,day(20)));
  for (const slot of slots) state = toggle(state,task.id,day(17),slot.key).nextSnapshot;
  assert.equal(toggle(state,task.id,day(20),slots[0].key + "#4").nextSnapshot,state);
  assert.equal(state.taskLogs.length,3);
  assert.equal(completed(task,state.taskLogs,day(20)),true);
  assert.equal(completed(task,state.taskLogs,day(21)),false);
});

import { calculateTaskAchievement } from "../out/tests/domain/progression/achievement.js";

test("目標の予定回数は存在しない月を除外し、時間帯・週の枠を数える", () => {
  const state = createAvatarDemoSnapshot();
  const task = state.tasks[0];
  const rate = () => calculateTaskAchievement(task, state.goals[0], [{taskId:task.id,periodKey:"2026-01-31"}]);
  task.frequencyType = "daily";
  task.schedule = {start:"2026-01-01",end:"2026-03-31",monthDay:31};
  assert.equal(rate(), 1/2);
  task.schedule.labels = ["朝","夜"];
  assert.equal(rate(), 1/4);
  task.schedule = {start:"2026-01-01",end:"2026-01-05",weekdays:[4,1]};
  assert.equal(rate(), 1/2);
  task.frequencyType = "weekly";
  task.schedule = {start:"2026-01-01",end:"2026-01-05",weeklyCount:3};
  assert.equal(rate(), 1/6);
});

import { canUndo, meetsTarget, setException, settleDays } from "../out/tests/domain/tasks/records.js";
import { overdue } from "../out/tests/domain/tasks/schedule.js";

test("数値条件を満たす実績だけ保存し、不正値や未入力に報酬を出さない", () => {
  const state = habitState({});
  const [task] = state.tasks;
  const date = new Date("2026-12-17T15:00:00+09:00");
  task.target = { value: 20, operator: ">=", unit: "分" };
  const record = actual => toggle(state, task.id, date, undefined, { operationId: "a", action: "complete", actual }).nextSnapshot;
  for (const value of [19, undefined, null, "", NaN, Infinity, 1e100]) assert.equal(record(value), state);
  const next = record(20);
  assert.equal(next.taskLogs[0].actual,20);
  assert.deepEqual(next.taskLogs[0].target,task.target);
  assert.equal(meetsTarget({...task.target, operator:"<="}, 21),false);
  assert.equal(meetsTarget({...task.target, operator:"="}, 20),true);
  assert.equal(meetsTarget({...task.target, operator:"="}, 19),false);
});

test("完了の再送・二重取消を拒否し、再完了も初回と同額", () => {
  const initial = habitState({});
  const [task] = initial.tasks;
  const at = new Date(2026,11,17);
  const complete = { action:"complete", operationId:"one" };
  const apply = (s, op) => toggle(s,task.id,at,undefined,op).nextSnapshot;
  const done = apply(initial,complete);
  assert.equal(apply(done,complete),done);
  assert.equal(apply(done,{...complete,operationId:"two"}),done);
  const undo = {action:"undo",operationId:"three",logId:done.taskLogs[0].id};
  const reversed = apply(done,undo);
  assert.equal(reversed.profile.totalExp,initial.profile.totalExp);
  assert.equal(apply(reversed,undo),reversed);
  assert.equal(apply(reversed,complete),reversed);
  const edited = {...reversed,tasks:[{...task,expReward:500}]};
  const again = apply(edited,{...complete,operationId:"four"});
  assert.equal(again.profile.totalExp,done.profile.totalExp);
  assert.equal(apply(again,{...undo,operationId:"five"}),again);
});

test("週・単発とも完了時の現地日付が変わったら取り消せない", () => {
  for (const freq of ["once","weekly"]) {
    const state = habitState({},freq);
    const [task] = state.tasks;
    const done = toggle(state,task.id,new Date("2026-12-17T23:59:00+09:00")).nextSnapshot;
    const midnight = new Date("2026-12-18T00:00:00+09:00");
    assert.equal(toggle(done,task.id,midnight).nextSnapshot,done);
    assert.ok(canUndo({...done.taskLogs[0],timeZone:"America/New_York"},midnight));
    assert.equal(canUndo({...done.taskLogs[0],timeZone:"invalid"},midnight),false);
  }
});

test("当日のみ休息・スキップを戻せる。完了済みは除外不可、未達成は一度だけ確定", () => {
  const at = new Date(2026,11,17);
  const next = new Date(2026,11,18);
  const state = settleDays(habitState({labels:["朝","昼","夕","夜"]}),at);
  const [task] = state.tasks;
  task.createdAt = at.toISOString();
  const [a,b,c] = scheduledSlots(task,at);
  const day = "2026-12-17";
  const rested = setException(state,task.id,a.key,day,"rest",at);
  assert.equal(scheduledSlots(rested.tasks[0],at).length,3);
  assert.equal(scheduledSlots(setException(rested,task.id,a.key,day,null,at).tasks[0],at).length,4);
  assert.equal(setException(rested,task.id,a.key,day,null,next),rested);
  assert.equal(toggle(rested,task.id,at,a.key).nextSnapshot,rested);
  const skipped = setException(rested,task.id,b.key,day,"skip",at);
  const done = toggle(skipped,task.id,at,c.key).nextSnapshot;
  assert.equal(setException(done,task.id,c.key,day,"rest",at),done);
  const settled = settleDays(done,next);
  assert.deepEqual(settled.missed.map(m=>m.label),["夜"]);
  assert.equal(settleDays(settled,next),settled);
  assert.equal(scheduledSlots(task,next).length,4);
});

test("週の未実施分は週末に確定し、期限超過の単発は後から達成できる", () => {
  const sun = new Date(2026,11,20);
  const mon = new Date(2026,11,21);
  const weekly = settleDays(habitState({weeklyCount:3},"weekly"),sun);
  const [task] = weekly.tasks;
  task.createdAt = sun.toISOString();
  const done = toggle(weekly,task.id,sun).nextSnapshot;
  assert.equal(settleDays(done,mon).missed.length,2);
  const once = settleDays(habitState({},"deadline"),sun);
  const [one] = once.tasks;
  one.dueDate = "2026-12-20";
  assert.equal(overdue(one,[],sun),false);
  assert.ok(overdue(one,[],mon));
  assert.equal(settleDays(once,mon).missed.length,0);
  assert.equal(overdue(one,toggle(once,one.id,mon).nextSnapshot.taskLogs,mon),false);
});

test("予定変更で非表示になった記録も本人が当日中に指定して取り消せる", () => {
  const state = habitState({});
  const at = new Date(2026,11,17);
  const id = state.tasks[0].id;
  const done = toggle(state,id,at).nextSnapshot;
  const log = done.taskLogs[0];
  done.tasks[0].isActive = false;
  const undo = {action:"undo", operationId:"correction",logId:log.id};
  assert.equal(toggle(done,id,at,log.periodKey,{...undo,logId:"wrong"}).nextSnapshot,done);
  assert.equal(toggle(done,id,at,log.periodKey,undo).nextSnapshot.profile.totalExp,state.profile.totalExp);
});

test("休息は予定回数から除外し、当日戻すと元に戻る", () => {
  const state = createAvatarDemoSnapshot();
  const task = state.tasks[0];
  task.frequencyType = "daily";
  task.schedule = { start:"2026-12-17",end:"2026-12-18" };
  const day = "2026-12-18";
  const date = new Date(day + "T12:00:00");
  const logs = [{taskId:task.id,periodKey:"2026-12-17"}];
  const rate = s => calculateTaskAchievement(s.tasks[0],state.goals[0],logs);
  const rested = setException(state,task.id,day,day,"rest",date);
  assert.equal(rate(rested),1);
  assert.equal(rate(setException(rested,task.id,day,day,null,date)),0.5);
});

import { growthLevel } from "../out/tests/domain/progression/rules.js";

test("LV-01/02 累積EXPの境界とLv100の余剰EXP", () => {
  for (const [total, level] of [[0,1],[199,1],[200,2],[449,2],[450,3],[1100,5],[3600,10],[9199,16],[9200,17],[10200,18],[92199,99],[92200,100],[95000,100]]) {
    const result = growthLevel(total);
    assert.equal(result.totalExp,total);
    assert.equal(result.level,level);
    if (level === 100) {
      assert.equal(result.nextLevelExp,null);
      assert.equal(result.remainingToNext,null);
      assert.equal(result.currentLevelExp,0);
    } else assert.equal(result.remainingToNext,result.nextLevelExp-result.currentLevelExp);
  }
  for (const bad of [-1,0.1,Infinity,NaN]) assert.throws(() => growthLevel(bad));
});

import { taskExp, largeChange } from "../out/tests/domain/progression/evaluation.js";

test("EXP-01〜03 時間区分・四捨五入・資料の5例と入力範囲", () => {
  const exp = (minutes,difficulty,contribution) => taskExp({minutes,difficulty,contribution});
  for (const [t,d,c,expected] of [[0,1,1,10],[3,1,4,30],[20,2,3,40],[15,3,4,60],[45,4,4,70],[120,5,5,100]]) {
    assert.equal(exp(t,d,c),expected);
  }
  const times = [4,5,14,15,29,30,59,60,89,90,119,120];
  assert.deepEqual(times.map(t=>exp(t,1,1)),[10,20,20,20,20,30,30,30,30,40,40,40]);
  assert.deepEqual(times.map(t=>exp(t,2,2)),[30,30,30,40,40,40,40,50,50,50,50,60]);
  for (const args of [[-1,3,3],[1.5,3,3],[NaN,3,3],[0,0,3],[0,6,1],[0,2.5,3],[0,3,6],[0,1,0]]) {
    assert.throws(()=>exp(...args),/INVALID_EVALUATION/);
  }
});

test("EXP-04 警告の境界と提案の直接EXP無視、取り消し再達成の評価固定", () => {
  const evaluation = {minutes:15,difficulty:3,contribution:4};
  assert.ok(largeChange(evaluation,{...evaluation,difficulty:5}));
  assert.ok(largeChange(evaluation,{...evaluation,minutes:30}));
  assert.ok(largeChange(evaluation,{...evaluation,minutes:7}));
  assert.ok(!largeChange(evaluation,{...evaluation,minutes:29}));
  const { nextSnapshot } = applyApprovedGoalPlan(createAvatarDemoSnapshot(), {
    title:"英語",category:"study",description:"",deadline:null,milestones:[],
    tasks:[{title:"単語",description:"",dueDate:null,frequencyType:"daily",evaluation,expReward:500}],
  });
  const task = nextSnapshot.tasks.find(t=>t.title==="単語");
  assert.equal(task.expReward,60);
  const at = new Date(2026,11,18);
  const done = toggle(nextSnapshot,task.id,at).nextSnapshot;
  assert.equal(done.taskLogs[0].ruleVersion,"standard-v1");
  const undone = toggle(done,task.id,at).nextSnapshot;
  task.evaluation = {minutes:120,difficulty:5,contribution:5};
  const again = toggle(undone,task.id,at).nextSnapshot;
  assert.deepEqual(again.taskLogs[0].evaluation,evaluation);
  assert.equal(again.taskLogs[0].expEarned,60);
  assert.equal(toggle(again,task.id,new Date(2026,11,19)).expDelta,100);
});

import { countPeriods } from "../out/tests/domain/progression/streak.js";

test("ST-01〜03 休息と予定外を飛ばし、未達成では最高記録を保持する", () => {
  const week = ["done","excluded","done","excluded","done"];
  assert.deepEqual(countPeriods([...week,"pending"]),{current:3,best:3});
  assert.deepEqual(countPeriods([...week,"missed","done"]),{current:1,best:3});
  assert.deepEqual(countPeriods(["excluded","pending"]),{current:0,best:0});
});

import { periodResult } from "../out/tests/domain/progression/streak.js";

test("予定0件で達成扱いにせず、締め切り後だけ未達成とする", () => {
  assert.equal(periodResult(0,0,true),"excluded");
  assert.equal(periodResult(2,1,false),"pending");
  assert.equal(periodResult(2,1,true),"missed");
  assert.equal(periodResult(2,2,false),"done");
  assert.throws(() => periodResult(1,2,true));
});

import { conditionScore } from "../out/tests/domain/progression/conditions.js";

test("CON-01/02 基本値と7日補正の検算、0〜100と回復上限", () => {
  for (const adjust of [false,true]) {
    let score = 100;
    for (let day=1; day<=7; day++) score = conditionScore(score,0,day,0,day,adjust);
    assert.equal(score,adjust ? 3 : 36);
  }
  assert.equal(conditionScore(100,0,1,0,1,true),95);
  assert.equal(conditionScore(80,1,0,1,0,true),90);
  assert.equal(conditionScore(65,4,0,4,0,true),85);
  assert.equal(conditionScore(95,1,0,1,0,true),100);
  assert.equal(conditionScore(1,0,5,0,7,true),0);
});

import { defaultTags, conditionBand } from "../out/tests/domain/progression/conditions.js";

test("F05 初期タグとコンディション4段階の境界", () => {
  assert.deepEqual(defaultTags(false),["goalEngagement"]);
  assert.deepEqual(defaultTags(true),[]);
  assert.deepEqual([0,29,30,59,60,79,80,100].map(n => conditionBand(n).id),
    ["needs_recovery","needs_recovery","low","low","normal","normal","good","good"]);
});

import { growthRecords, moveDate } from "../out/tests/domain/progression/records.js";

test("成長記録の7日・30日境界、年越し、閏日と未記録の区別", () => {
  const state = createAvatarDemoSnapshot();
  const userId = state.profile.id;
  state.taskLogs = ["2026-12-25","2026-12-26","2027-01-01","2027-01-02"].map(day => ({
    taskId:"t", userId, completedAt:day + "T12:00:00", periodKey:day,
  }));
  const week = growthRecords(state,"2027-01-01",7);
  assert.equal(week.days[0].date,"2026-12-26");
  assert.equal(week.done,2);
  assert.equal(week.activeDays,2);
  assert.equal(growthRecords(state,"2027-01-01",30).done,3);
  assert.equal(moveDate("2028-03-01",-1),"2028-02-29");
  assert.equal(growthRecords(state,"2026-12-24",7).rate,null);
});

test("成長記録は取消・再達成・ボーナスの純増を表示し、休息と重複を除外", () => {
  const state = createAvatarDemoSnapshot();
  const userId = state.profile.id;
  const day = "2026-12-18";
  const at = "2026-12-17T15:00:00Z"; // Japan midnight
  state.tasks = [{ id:"t", userId, goalId:"g", exceptions:[{key:"rest", day,reason:"rest"}] }];
  const log = { userId, taskId:"t",periodKey:day,completedAt:at };
  state.taskLogs = [log,log,{ ...log,userId:"other",periodKey:"other" }];
  state.missed = [day,"rest","missed","missed"].map(key => ({taskId:"t",day,key}));
  state.expLogs = [[60,6],[-60,-6],[60,6],[30,10]].map(([expDelta,coinDelta]) =>
    ({userId,expDelta,coinDelta,createdAt:at}));
  state.expLogs.push({userId:"other",expDelta:100,coinDelta:50,createdAt:at});
  const report = growthRecords(state,day,7);
  assert.equal(report.days.at(-1).done.length,1);
  assert.equal(report.missed,1);
  assert.equal(report.goalCounts.get("g"),1);
  assert.equal(report.rate,50);
  assert.equal(report.exp,90);
  assert.equal(report.coins,16);
  state.taskLogs = [];
  state.missed = [];
  state.expLogs = state.expLogs.slice(0,2);
  const undone = growthRecords(state,day,7);
  assert.equal(undone.done,0);
  assert.equal(undone.exp,0);
  assert.equal(undone.coins,0);
  assert.equal(undone.hasCoins,true);
  assert.equal(growthRecords(state,"2026-12-17",7).hasCoins,false);
});

import { previousMonday, weekPair, localReport, updateWeeklyReport } from "../out/tests/domain/progression/weeklyReport.js";

test("週間レポートは前週月曜から日曜までを比較し週別に保存・更新・削除", () => {
  const today = "2027-01-04";
  const start = previousMonday(today);
  assert.equal(start,"2026-12-28");
  assert.equal(previousMonday("2027-01-10"),start);
  const state = createAvatarDemoSnapshot();
  state.taskLogs = ["2026-12-27",start,"2027-01-03",today].map(day =>
    ({userId:state.profile.id,taskId:"t",periodKey:day,completedAt:day+"T12:00:00+09:00"}));
  state.missed = [{taskId:"t",key:"m",day:start}];
  const pair = weekPair(state,start);
  assert.deepEqual(pair,{week:{done:2,missed:1,activeDays:2},previous:{done:1,missed:0,activeDays:1}});
  const value = {...pair,start,text:localReport(pair),source:"local-fallback",memo:"記録"};
  for (const date of [today,"2026-12-29"]) assert.equal(updateWeeklyReport(state,date,today,{...value,start:date}),state);
  const saved = updateWeeklyReport(state,start,today,value);
  const edited = updateWeeklyReport(saved,start,today,{...value,memo:"更新"});
  assert.equal(saved.weeklyReports[start].memo,"記録");
  assert.equal(edited.weeklyReports[start].memo,"更新");
  assert.equal(edited.taskLogs,state.taskLogs);
  assert.deepEqual(updateWeeklyReport(edited,start,today,null).weeklyReports,{});
});

import { suggestSize, finishGoal, trophies } from "../out/tests/domain/goals/rewards.js";

test("規模案の期間境界と負担、登録時の固定、本人の記録と初回のみのトロフィー", () => {
  const start = "2026-01-01";
  assert.deepEqual([null,"2026-01-08","2026-01-31","2026-04-01","2026-06-30"]
    .map(day => suggestSize(start,day,[])),["XS","S","M","L","XL"]);
  assert.equal(suggestSize(start,null,[{evaluation:{minutes:60,difficulty:4}}]),"S");
  const state = createAvatarDemoSnapshot();
  const userId = state.profile.id;
  const goal = {id:"g",userId,title:"Original",status:"active",rewardSize:"M"};
  state.goals = [goal];
  state.tasks = [{id:"t",goalId:"g",userId}];
  state.taskLogs = [{taskId:"t",userId:"other"}];
  assert.equal(trophies(finishGoal(state,goal,"XL",true,start)).length,0);
  state.taskLogs.push({taskId:"t",userId});
  assert.equal(trophies(finishGoal(state,goal,"XL",false,start)).length,0);
  const done = finishGoal(state,goal,"XL",true,start);
  assert.equal(done.profile.totalExp,state.profile.totalExp+500);
  assert.equal(trophies(done)[0].coinDelta,200);
  const again = finishGoal({...done,goals:[goal]},goal,"XL",true,start);
  assert.equal(trophies(again).length,1);
  const old = {...goal,rewardExcluded:true};
  assert.equal(trophies(finishGoal({...state,goals:[old]},old,"M",true,start)).length,0);
});

import { continueGoal, previousGoal } from "../out/tests/domain/goals/continuation.js";
import { applyApprovedGoalPlan as registerNext } from "../out/tests/lib/storage/localRepository.js";

test("達成後は選んだ繰り返しだけを別IDの習慣に変換し、付与・履歴・重複を防ぐ", () => {
  const state = createAvatarDemoSnapshot();
  const userId = state.profile.id;
  state.goals = [{id:"g",userId,status:"completed"}];
  const source = {id:"t",userId,goalId:"g",title:"読む",isActive:true,frequencyType:"daily",
    conditionTags:["goalEngagement"],exceptions:[{}],pendingFrequency:{from:"2027-01-01"},
    schedule:{start:"2026-01-01",end:"2026-12-31",weekdays:[5],labels:["朝","夜"]}};
  state.tasks = [source,{...source,id:"w",frequencyType:"weekly",schedule:{weeklyCount:3}},
    {...source,id:"once",frequencyType:"once"},{...source,id:"deadline",frequencyType:"deadline"},
    {...source,id:"foreign",userId:"other"},{...source,id:"paused",isActive:false}];
  const now = new Date("2026-12-31T23:30:00+09:00");
  let seq = 0;
  const copy = (s,ids) => continueGoal(s,"g",ids,now,() => "new"+(++seq));
  for (const bad of ["once","deadline","foreign","paused","absent"]) assert.equal(copy(state,["t",bad]),state);
  const saved = copy(state,["t","t","w"]);
  const [daily,weekly] = saved.tasks;
  assert.equal(saved.tasks.length,state.tasks.length+2);
  assert.equal(daily.kind,"habit");
  assert.deepEqual(daily.origin,{goalId:"g",taskId:"t"});
  assert.deepEqual(daily.schedule,{start:"2027-01-01",weekdays:[5],labels:["朝","夜"]});
  assert.deepEqual(weekly.schedule,{start:"2027-01-04",weeklyCount:3});
  assert.equal(daily.goalId,null);
  assert.equal(daily.pendingFrequency,undefined);
  assert.equal(daily.exceptions,undefined);
  assert.deepEqual(daily.conditionTags,[]);
  assert.equal(saved.tasks[2],source);
  for (const key of ["expLogs","taskLogs","profile","goals"]) assert.equal(saved[key],state[key]);
  assert.equal(copy(saved,["t"]),saved);
  const ended = copy(saved,null);
  assert.equal(ended.goals[0].archivedFrom,"completed");
  assert.equal(ended.goals[0].status,"archived");
  assert.equal(ended.tasks,saved.tasks);
  assert.equal(copy(ended,["w"]),ended);
});

test("次の目標は別IDで達成済みの本人の目標にだけリンクする", () => {
  const s = createAvatarDemoSnapshot();
  const goal = {id:"g",userId:s.profile.id,status:"completed"};
  s.goals = [goal];
  const input = {title:"次",description:"",category:"study",deadline:null,tasks:[],milestones:[],previousGoalId:"g"};
  const {createdGoal,nextSnapshot} = registerNext(s,input);
  assert.notEqual(createdGoal.id,goal.id);
  assert.equal(createdGoal.previousGoalId,"g");
  assert.equal(previousGoal(nextSnapshot,"g"),goal);
  assert.equal(s.goals.length,1);
  for (const patch of [{status:"active"},{userId:"other"},{deletedAt:"past"}]) {
    assert.equal(registerNext({...s,goals:[{...goal,...patch}]},input).createdGoal.previousGoalId,undefined);
  }
});

import { defaultInk, inks, readableInk, validInk, stampDays } from "../out/tests/domain/journal.js";

test("手帳の配色は6桁の色だけを使い、淡色では白文字の読みやすさを確保", () => {
  assert.equal(inks.length,6);
  for (const value of ["red","#abc","#00000000","url(x)",null]) {
    assert.equal(validInk(value),false);
    assert.equal(readableInk(value),defaultInk);
  }
  for (const color of [...inks.map(i=>i[1]),"#ffffff","#ffff00","#00ffff","#00ff33","#000000"]) {
    const rgb = readableInk(color).slice(1).match(/../g).map(hex=>parseInt(hex,16)/255);
    const lum = rgb.reduce((sum,n,i)=>sum+[0.2126,0.7152,0.0722][i]*(n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4),0);
    assert.ok(1.05/(lum+0.05)>=4.5);
  }
});

test("花印は年をまたぐ7日間を表示し、当日の最後の達成を取り消したときだけ消える", () => {
  const day = "2027-01-02";
  const log = {userId:"a",completedAt:"2027-01-01T15:00:00Z"};
  const earlier = {...log,completedAt:"2027-01-01T14:59:59Z"};
  const other = {...log,userId:"b"};
  const week = stampDays(day,[log,log,earlier,other],"a");
  assert.equal(week[0].day,"2026-12-27");
  assert.equal(week.length,7);
  assert.deepEqual(week.filter(item=>item.marked).map(item=>item.day),["2027-01-01",day]);
  assert.equal(stampDays(day,[log,other],"a").at(-1).marked,true);
  assert.equal(stampDays(day,[other],"a").at(-1).marked,false);
});
