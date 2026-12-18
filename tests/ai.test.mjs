import test from "node:test";
import assert from "node:assert/strict";
import { configuredGoalProvider, generateFollowUpQuestions, generateGoalPlan } from "../out/tests/lib/ai/planner.js";
import { questionsResponseSchema, aiProposedPlanSchema, editedPlanSchema, planRequestSchema } from "../out/tests/lib/ai/schemas.js";
import { startTaskReview } from "../out/tests/lib/ai/taskSuggestions.js";
import { approvePlan } from "../out/tests/lib/storage/approvePlan.js";
import { createInitialSnapshot, applyApprovedGoalPlan } from "../out/tests/lib/storage/localRepository.js";

const input = { title: "英語を話す", category: "study", deadline: "2027-03-31",
  description: "", answers: { daily_time: "週末にまとめて取り組みたい" } };

// This file runs in an isolated node:test worker. Never contact a real provider.
process.env.GEMINI_API_KEY = process.env.OPENAI_API_KEY = "mock-key";
delete process.env.GOAL_AI_PROVIDER;
const calls = [];
let reply;
globalThis.fetch = async (url, init) => {
  calls.push({ url, init });
  return reply();
};

test("キーだけでは通信せず、7カテゴリの計画を編集して一括登録できる", async () => {
  for (const category of ["study","certification","diet","fitness","habit","finance","other"]) {
    const data = { ...input, category };
    questionsResponseSchema.parse(await generateFollowUpQuestions(data));
    const draft = await generateGoalPlan(data);
    assert.equal(draft.source, "local-fallback");
    assert.ok(!draft.tasks.some(t => t.frequencyType === "daily"));
    const before = createInitialSnapshot();
    const edited = editedPlanSchema.parse({ milestones: draft.milestones, tasks: [
      { ...draft.tasks[0], title: "編集したタスク", frequencyType: "deadline", dueDate: input.deadline },
    ] });
    const { nextSnapshot, createdGoal } = applyApprovedGoalPlan(before, { ...data, ...edited });
    assert.ok(!before.goals.includes(createdGoal));
    const saved = nextSnapshot.tasks.find(t => t.goalId === createdGoal.id);
    assert.equal(saved.title, "編集したタスク");
    assert.equal(saved.dueDate, input.deadline);
    assert.ok(nextSnapshot.milestones.some(m => m.goalId === createdGoal.id && m.id === saved.milestoneId));
    assert.equal(nextSnapshot.profile.totalExp, before.profile.totalExp);
  }
  assert.equal(calls.length, 0);
});

test("EXPや未知タグ、日付不正、参照切れ、重複ID、空の選択肢を拒否", async () => {
  const plan = await generateGoalPlan(input);
  const item = plan.tasks[0];
  for (const patch of [{ expReward: 500 }, { conditionTags: ["unknown"] },
    { evaluation: { ...item.evaluation, difficulty: 6 } }, { frequencyType: "deadline" },
    { dueDate: "2027-02-29" }, { milestoneTempId: "missing" }, { title: "   " }]) {
    assert.equal(aiProposedPlanSchema.safeParse({ ...plan, tasks: [{ ...item, ...patch }] }).success, false);
  }
  assert.throws(() => aiProposedPlanSchema.parse({ ...plan, tasks: [item, item] }));
  assert.throws(() => planRequestSchema.parse({ ...input, title: " " }));
  const data = await generateFollowUpQuestions(input);
  data.questions[1].options = [];
  assert.throws(() => questionsResponseSchema.parse(data));
});

test("制約を時間・頻度・振り返りに反映し、未回答の希望を仮定しない", async () => {
  const questions = await generateFollowUpQuestions(input);
  const [weekly, short, simple] = questions.questions.find(q => q.id === "constraint").options;
  const plan = answers => generateGoalPlan({ ...input, answers });
  const limited = await plan({ daily_time: "1日1時間以上", constraint: short });
  assert.ok(limited.tasks.every(t => t.evaluation.minutes <= 10));
  assert.ok((await plan({ constraint: weekly })).tasks.every(t => t.frequencyType !== "daily"));
  assert.equal((await plan({ constraint: simple })).tasks.length, 3);
  assert.equal((await plan({})).tasks[1].evaluation.minutes, 15);
  assert.equal((await plan({ daily_time: "1日1時間以上" })).tasks[1].evaluation.minutes, 60);
});

test("承認した目標の保存確認が届くまで反映せず、同じ応答で二度遷移しない", async () => {
  const snapshot = createInitialSnapshot();
  const plan = await generateGoalPlan(input);
  const accepted = [];
  let pending, finish;
  approvePlan(snapshot, { ...input, ...plan, criterion: "英語で発表する" },
    (next, done) => { pending = next; finish = done; },
    (saved, goal) => accepted.push({ saved, goal }));
  assert.equal(snapshot.goals.length + 1, pending.goals.length);
  finish(snapshot);
  finish({ ...pending, profile: { ...pending.profile, id: "other" } });
  assert.equal(accepted.length, 0);
  finish(pending);
  finish(pending);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].goal.criterion, "英語で発表する");
  assert.equal(accepted[0].saved.tasks.length, snapshot.tasks.length + plan.tasks.length);
});

test("追加候補は実践タスクだけに提案し、選択した項目だけを保存する", async () => {
  for (const [title, axis] of [["部屋を片付けたい","roomCleanliness"], ["歯みがき","hygiene"],
    ["身だしなみを整える","grooming"], ["早寝早起き","vitality"]]) {
    const params = { ...input, title, category: "habit" };
    const draft = await generateGoalPlan(params);
    const tasks = draft.tasks.map(startTaskReview);
    assert.deepEqual(tasks.filter(t => t.proposedConditionTags?.length).map(t => t.proposedConditionTags), [[axis]]);
    assert.ok(tasks.every(t => t.evaluation.reason && t.evaluation.reason.length <= 200));
    const main = tasks[1];
    assert.deepEqual(main.conditionTags, ["goalEngagement"]);
    const save = task => {
      const edited = editedPlanSchema.parse({ milestones: draft.milestones, tasks: [task] });
      return applyApprovedGoalPlan(createInitialSnapshot(), { ...params, ...edited }).nextSnapshot.tasks[0];
    };
    const original = save(main);
    assert.deepEqual(original.conditionTags, ["goalEngagement"]);
    assert.ok(!("proposedConditionTags" in original));
    for (const selected of [[], [axis], ["goalEngagement", axis]]) {
      const saved = save({ ...main, conditionTags: selected });
      assert.deepEqual(saved.conditionTags, selected);
      assert.equal(saved.expReward, original.expReward);
    }
    const revised = save({ ...main, evaluation: { ...main.evaluation, difficulty: 5 } });
    assert.equal(revised.evaluation.difficulty, 5);
    assert.equal(revised.proposedEvaluation.difficulty, main.evaluation.difficulty);
  }
});

test("AIからの確定タグ・重複候補・未知の候補・評価理由の欠落を拒否", async () => {
  const plan = await generateGoalPlan(input);
  const task = plan.tasks[1];
  for (const patch of [{ conditionTags: ["vitality"] }, { proposedConditionTags: ["unknown"] },
    { proposedConditionTags: ["hygiene", "hygiene"] }, { proposedConditionTags: ["goalEngagement"] },
    { evaluation: { ...task.evaluation, reason: " " } }]) {
    assert.throws(() => aiProposedPlanSchema.parse({ ...plan, tasks: [{ ...task, ...patch }] }));
  }
});

test("モデル未指定、利用未選択、送信先の不一致、連絡先は外部へ送らない", async () => {
  process.env.GOAL_AI_PROVIDER = "gemini";
  delete process.env.GEMINI_MODEL;
  assert.equal(configuredGoalProvider(), null);
  const approved = { ...input, externalProvider: "gemini" };
  await generateGoalPlan(approved);
  process.env.GEMINI_MODEL = "test-model";
  assert.equal(configuredGoalProvider(), "gemini");
  await generateGoalPlan(input);
  await generateFollowUpQuestions({ ...input, externalProvider: "openai" });
  await generateFollowUpQuestions({ ...approved, title: "連絡先 test@example.com" });
  await generateGoalPlan({ ...approved, answers: { q: "０９０－１２３４－５６７８" } });
  const safe = await generateGoalPlan({ ...approved, title: "断食に挑戦" });
  assert.doesNotMatch(JSON.stringify(safe), /断食/);
  assert.equal(calls.length, 0);
  delete process.env.GOAL_AI_PROVIDER;
});

test("明示した接続先だけを使い、429・タイムアウト・不正な出力は再送せずローカル案に戻る", async () => {
  const plan = await generateGoalPlan(input);
  for (const provider of ["gemini", "openai"]) {
    process.env.GOAL_AI_PROVIDER = provider;
    process.env.GEMINI_MODEL = "test-model";
    const approved = { ...input, externalProvider: provider, description: "秘密メモ",
      criterion: "英語の発表", answers: { q1: "週末", q2: "" },
      questionLabels: { q1: "時間帯", q2: "空欄の質問" } };
    const response = text => Response.json(provider === "gemini"
      ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] });
    reply = () => response(JSON.stringify({...plan,suggestedSize:"M"}));
    const sized = await generateGoalPlan(approved);
    assert.equal(sized.source, provider);
    assert.equal(sized.suggestedSize,"M");
    assert.equal(aiProposedPlanSchema.safeParse({...plan,suggestedSize:"XXL"}).success,false);
    const { url, init } = calls.at(-1);
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.redirect, "error");
    if (provider === "gemini") {
      const schema = JSON.parse(init.body).generationConfig.responseJsonSchema;
      assert.ok(schema.properties.tasks.items.required.includes("evaluation"));
      reply = () => Response.json({ candidates: [{ content: { parts: [
        { thought: true, text: "ignored" }, { text: JSON.stringify(plan).slice(0, 40) },
        { text: JSON.stringify(plan).slice(40) },
      ] } }] });
      assert.equal((await generateGoalPlan(approved)).source, provider);
    }
    assert.ok(init.body.includes("時間帯") && init.body.includes("英語の発表"));
    assert.doesNotMatch(init.body, /秘密メモ|空欄の質問|mock-key/);
    const questions = await generateFollowUpQuestions(input);
    reply = () => response(JSON.stringify(questions));
    assert.equal((await generateFollowUpQuestions(approved)).source, provider);
    assert.doesNotMatch(calls.at(-1).init.body, /秘密メモ|英語の発表|時間帯/);
    assert.equal(new URL(url).hostname, provider === "gemini" ? "generativelanguage.googleapis.com" : "api.openai.com");
    for (const [simulate, expected] of [
      [() => new Response("秘密メモ", { status: 429 }), /429/],
      [() => { throw new DOMException("秘密メモ", "TimeoutError"); }, /時間内/],
      [() => response(JSON.stringify({ ...plan, coachingNote: "食事を抜く" })), /安全確認/],
      [() => response("{"), /JSON/],
      [() => response(JSON.stringify({ ...plan, exp: 999 })), /入力形式/],
    ]) {
      reply = simulate;
      const count = calls.length;
      const fallback = await generateGoalPlan(approved);
      assert.equal(fallback.source, "local-fallback");
      assert.match(fallback.fallbackReason, expected);
      assert.doesNotMatch(fallback.fallbackReason, /秘密メモ|mock-key/);
      assert.equal(calls.length, count + 1);
    }
  }
});

import { applyReview, localReview, reviewStats, reviewInput } from "../out/tests/domain/tasks/review.js";
import { generateReview } from "../out/tests/lib/ai/planner.js";
import { evaluatedFields } from "../out/tests/domain/progression/evaluation.js";

const today = new Date("2026-12-14T12:00:00"); // Monday
function reviewFixture() {
  const base = createInitialSnapshot();
  const userId = base.profile.id;
  const task = { id: "t", title: "非公開", userId, goalId: "g", isActive: true, frequencyType: "daily",
    ...evaluatedFields({ minutes: 30, difficulty: 3, contribution: 4 }),
    exceptions: [{ day: "2026-12-13", key: "2026-12-13", reason: "rest" },
      { day: "2026-12-12", key: "2026-12-12", reason: "skip" }] };
  return { ...base, goals: [{ id:"g", userId, status:"active" },{ id:"h", userId, status:"active" },{ id:"p",userId,status:"paused" }],
    tasks: [task, { ...task, id:"w", goalId:"h",frequencyType:"weekly" },
      { ...task, id:"inactive", goalId:"p" }, { ...task, id:"habit", kind:"habit", goalId:null }],
    taskLogs: ["06","07","08","14"].map(d => ({ taskId:"t", userId, periodKey:"2026-12-"+d,
      completedAt:"2026-12-"+d+"T10:00:00", expEarned:60 })),
    missed: ["06","09","09","12","13","14"].map(d => ({ taskId:"t",key:"2026-12-"+d,day:"2026-12-"+d })),
  };
}

test("昨日まで7日間の実績と残り7日の負担。休息・スキップ・停止・週枠の重複を除外", () => {
  const state = reviewFixture();
  const stats = reviewStats(state, state.tasks[0], today);
  assert.deepEqual(stats.input, { done:2, missed:1, minutes:30, difficulty:3, goalMinutes:180, otherMinutes:30 });
  assert.equal(stats.slots,6);
  const empty = { ...stats.input, missed:0, done:0 };
  assert.equal(localReview(empty).minutes,30);
  assert.equal(localReview({ ...empty, done:5 }).difficulty,3);
});

test("承認で選択した評価だけを更新。古い版・翌日・報酬指定・引き上げは拒否", () => {
  const state = reviewFixture();
  const suggestion = localReview(reviewStats(state,state.tasks[0],today).input);
  const apply = (original, patch = {}, day = "2026-12-14") =>
    applyReview(state,original,"t",day,{ ...suggestion, ...patch },today);
  assert.equal(apply({ ...state }),state);
  assert.equal(apply(state,{}, "2026-12-13"),state);
  assert.equal(apply(state,{ expReward:999 }),state);
  assert.equal(apply(state,{ difficulty:4 }),state);
  const next = apply(state);
  for (const field of ["goals","profile","taskLogs","expLogs","missed"]) assert.equal(next[field], state[field]);
  assert.equal(next.tasks[1],state.tasks[1]);
  assert.equal(state.tasks[0].evaluation.minutes,30);
  assert.equal(next.tasks[0].evaluation.minutes,15);
  assert.equal(next.tasks[0].evaluation.difficulty,2);
  assert.equal(next.tasks[0].evaluation.contribution,4);
  assert.equal(next.tasks[0].frequencyType,"daily");
  assert.ok(next.tasks[0].expReward < state.tasks[0].expReward);
});

test("見直しで外部に送るのは選択時の集計値のみ。範囲外の提案はローカルに戻す", async () => {
  process.env.GOAL_AI_PROVIDER = "gemini";
  process.env.GEMINI_MODEL = "test-model";
  const state = reviewFixture();
  const { input } = reviewStats(state,state.tasks[0],today);
  assert.throws(() => reviewInput.parse({ ...input, title:"非公開" }));
  const before = calls.length;
  await generateReview(input);
  await generateReview({ ...input, missed:0, externalProvider:"gemini" });
  assert.equal(calls.length,before);
  const approved = { ...input, externalProvider:"gemini" };
  const respond = minutes => Response.json({ candidates:[{ content:{ parts:[{
    text:JSON.stringify({minutes,difficulty:2,reason:"少し短くしてみましょう。"}),
  }] } }] });
  reply = () => respond(10);
  assert.equal((await generateReview(approved)).source,"gemini");
  const prompt = JSON.parse(calls.at(-1).init.body).contents[0].parts[0].text;
  assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)),input);
  assert.doesNotMatch(prompt,/非公開/);
  reply = () => respond(99);
  assert.equal((await generateReview(approved)).source,"local-fallback");
});

import { activateFrequencies, frequencyStats, reserveFrequency, nextMonday, localFrequency } from "../out/tests/domain/tasks/frequencyReview.js";
import { plannedSlots } from "../out/tests/domain/tasks/schedule.js";
import { settleDays } from "../out/tests/domain/tasks/records.js";
import { calculateTaskAchievement } from "../out/tests/domain/progression/achievement.js";
import { generateFrequencyReview } from "../out/tests/lib/ai/planner.js";

function frequencyFixture(weekly = false) {
  const s = reviewFixture();
  s.tasks = [s.tasks[0]];
  s.tasks[0].exceptions = [];
  s.tasks[0].createdAt = s.goals[0].createdAt = "2026-12-07T12:00:00";
  s.goals[0].deadline = "2026-12-27";
  s.checkedThrough = "2026-12-13";
  s.missed = [{ taskId:"t",day:"2026-12-09",key:"2026-12-09" }];
  if (weekly) {
    s.tasks[0].frequencyType = "weekly";
    s.tasks[0].schedule = { start:"2026-12-07",weeklyCount:3 };
    s.missed[0].key = "2026-W50#3";
    s.missed[0].day = "2026-12-13";
  }
  return s;
}
const dateAt = day => new Date(day + "T12:00:00");
const reserve = (s, day) => reserveFrequency(s,s,"t","2026-12-14",day,today);

test("月曜から次の月曜を予約し取消可能。遅れて開いた日の前日までは旧予定を維持", () => {
  const s = frequencyFixture();
  assert.equal(nextMonday(today),"2026-12-21");
  assert.equal(nextMonday(dateAt("2026-12-20")),"2026-12-21");
  assert.equal(nextMonday(dateAt("2026-12-31")),"2027-01-04");
  assert.equal(localFrequency(frequencyStats(s,s.tasks[0],today)).removeDay,3);
  const pending = reserve(s,1);
  assert.equal(activateFrequencies(pending,dateAt("2026-12-20")),pending);
  assert.equal(reserve(pending,"cancel").tasks[0].pendingFrequency,undefined);
  assert.equal(reserve(pending,2),pending);
  const wed = dateAt("2026-12-23");
  const next = activateFrequencies(settleDays(pending,wed),wed);
  assert.ok(next.missed.some(m => m.day === "2026-12-21"));
  assert.equal(plannedSlots(next.tasks[0],dateAt("2026-12-21")).length,1);
  assert.equal(plannedSlots(next.tasks[0],dateAt("2026-12-28")).length,0);
  assert.equal(activateFrequencies(next,wed),next);
  assert.equal(next.taskLogs,s.taskLogs);
  assert.equal(next.expLogs,s.expLogs);
  assert.equal(next.tasks[0].expReward,s.tasks[0].expReward);
  const onTime = activateFrequencies(pending,dateAt("2026-12-21"));
  assert.equal(calculateTaskAchievement(onTime.tasks[0],s.goals[0],s.taskLogs),s.taskLogs.length/20);
});

test("週3回から2回へ。過去週の分母は維持し、記録のある週は延期", () => {
  const s = frequencyFixture(true);
  s.taskLogs = [];
  const pending = reserve(s,null);
  const monday = dateAt("2026-12-21");
  const next = activateFrequencies(pending,monday);
  assert.equal(plannedSlots(next.tasks[0],today).length,3);
  assert.equal(plannedSlots(next.tasks[0],monday).length,2);
  assert.equal(calculateTaskAchievement(next.tasks[0],s.goals[0],[{taskId:"t",periodKey:"2026-W50"}]),1/8);
  const logged = { ...pending,taskLogs:[{taskId:"t",periodKey:"2026-W52#3"}] };
  assert.equal(activateFrequencies(logged,monday).tasks[0].pendingFrequency.from,"2026-12-28");
});

test("曜日の範囲外・古い提案を拒否。単一曜日・間隔・月次の予定は維持", async () => {
  const s = frequencyFixture();
  const t = s.tasks[0];
  for (const rule of [{weekdays:[3]},{monthDay:9},{interval:3},{end:"2026-12-20"}]) {
    t.schedule = { start:"2026-12-07", ...rule };
    assert.equal(reserve(s,3),s);
  }
  t.schedule = { start:"2026-12-07",weekdays:[1,3,5],labels:["朝","夜"] };
  assert.equal(reserve(s,2),s);
  assert.equal(reserveFrequency(s,{...s},"t","2026-12-14",3,today),s);
  const next = activateFrequencies(reserve(s,3),dateAt("2026-12-21"));
  assert.deepEqual(next.tasks[0].schedule.weekdays,[1,5]);
  assert.deepEqual(next.tasks[0].schedule.labels,["朝","夜"]);
  process.env.GOAL_AI_PROVIDER = "gemini";
  process.env.GEMINI_MODEL = "test-model";
  const stats = frequencyStats(s,t,today);
  const request = { ...stats,externalProvider:"gemini" };
  const respond = removeDay => Response.json({ candidates:[{ content:{ parts:[{
    text:JSON.stringify({removeDay,reason:"余裕を作りましょう。"}),
  }] } }] });
  reply = () => respond(2);
  assert.equal((await generateFrequencyReview(request)).source,"local-fallback");
  reply = () => respond(3);
  assert.equal((await generateFrequencyReview(request)).source,"gemini");
  const prompt = JSON.parse(calls.at(-1).init.body).contents[0].parts[0].text;
  assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)),stats);
});

import { generateWeeklyReport } from "../out/tests/lib/ai/planner.js";

test("週間レポートは本人の選択時だけ2週の集計を送信", async () => {
  process.env.GOAL_AI_PROVIDER = "gemini";
  process.env.GEMINI_MODEL = "test-model";
  const pair = {week:{done:3,missed:1,activeDays:2},previous:{done:0,missed:0,activeDays:0}};
  const before = calls.length;
  await generateWeeklyReport(pair);
  await generateWeeklyReport({...pair,week:pair.previous,externalProvider:"gemini"});
  assert.equal(calls.length,before);
  reply = () => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({reflection:"続きました。",nextStep:"また明日。"})}]}}]});
  const request = {...pair,externalProvider:"gemini",memo:"private"};
  assert.equal((await generateWeeklyReport(request)).source,"gemini");
  const prompt = JSON.parse(calls.at(-1).init.body).contents[0].parts[0].text;
  assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)),pair);
  reply = () => Response.json({});
  assert.equal((await generateWeeklyReport(request)).source,"local-fallback");
});

import { reviewCandidates } from "../out/tests/domain/tasks/review.js";

test("見直し候補は有効な目標タスクだけを未達成数順に表示し、詳細の集計と一致", () => {
  const state = reviewFixture();
  state.tasks.push({...state.tasks[0],id:"old",evaluation:undefined});
  for (const taskId of ["inactive","habit","old","w"]) {
    for (const day of ["2026-12-09","2026-12-10"]) state.missed.push({taskId,day,key:day});
  }
  state.missed.push({taskId:"t",day:"2026-12-08",key:"2026-12-08"});
  const rows = reviewCandidates(state,today);
  assert.deepEqual(rows.map(r => [r.task.id,r.done,r.missed]), [["w",0,2],["t",2,1]]);
  for (const row of rows) {
    const {input} = reviewStats(state,row.task,today);
    assert.equal(input.done,row.done);
    assert.equal(input.missed,row.missed);
  }
  state.missed = [];
  assert.deepEqual(reviewCandidates(state,today),[]);
});

import { generateCoach } from "../out/tests/lib/ai/planner.js";
import { coachInput, localCoach } from "../out/tests/lib/ai/coach.js";

test("相談は今回の入力と明示した1往復だけを送る", async () => {
  process.env.GOAL_AI_PROVIDER = "gemini";
  process.env.GEMINI_MODEL = "test-model";
  const message = "忙しい日はどうしよう";
  const previous = {message:"続けたい",reply:"少しずつ試しましょう"};
  const input = {message,externalProvider:"gemini"};
  assert.match(localCoach(message),/5分/);
  for (const extra of [{memo:"private"},{message:" "},{message:"あ".repeat(501)},
    {previous:[previous]},{previous:{...previous,userId:"private"}}]) {
    assert.equal(coachInput.safeParse({...input,...extra}).success,false);
  }
  reply = () => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({reply:"まず一つ選ぼう。"})}]}}]});
  for (const payload of [{message},{message,previous}]) {
    const result = await generateCoach({...input,...payload});
    assert.equal(result.source,"gemini");
    const prompt = JSON.parse(calls.at(-1).init.body).contents[0].parts[0].text;
    assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)),payload);
  }
});

test("相談の送信前チェックと回答検証、通信失敗時の代替", async () => {
  const input = {message:"習慣を続けたい",externalProvider:"gemini"};
  const before = calls.length;
  for (const fields of [{message:"user@example.com"},{message:"投資の銘柄"},
    {previous:{message:"前回",reply:"断食"}}]) {
    assert.equal((await generateCoach({...input,...fields})).source,"local");
  }
  assert.equal(calls.length,before);
  for (const value of [{reply:"断食"},{reply:"ok",coins:100},{reply:"あ".repeat(601)}]) {
    reply = () => Response.json({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]});
    assert.equal((await generateCoach(input)).source,"local");
  }
  reply = () => {throw new Error("private");};
  const fallback = await generateCoach(input);
  assert.equal(fallback.source,"local");
  assert.doesNotMatch(JSON.stringify(fallback),/private/);
});

import { goalWorkload, workloadMessage } from "../out/tests/domain/tasks/review.js";

test("目標横断の残り時間は優先度順で、自由枠を重複させず相談文に名前を含めない", () => {
  const state = reviewFixture();
  state.goals[0].title = "秘密の目標";
  state.goals[1].priority = "high";
  const task = state.tasks[0];
  state.tasks.push(
    {...task,id:"legacy",evaluation:undefined},
    {...task,id:"once",frequencyType:"once"},
    {...task,id:"deadline",frequencyType:"deadline"},
    {...task,id:"deleted",deletedAt:"2026-12-13"},
    {...task,id:"other",userId:"someone"},
  );
  task.exceptions.push({day:"2026-12-15",key:"2026-12-15",reason:"rest"});
  const load = goalWorkload(state,today);
  assert.deepEqual(load.rows.map(r => [r.goal.id,r.minutes,r.slots,r.unknown]),[["h",30,1,0],["g",150,11,6]]);
  assert.equal(load.slots,12);
  assert.equal(load.minutes,180);
  assert.equal(load.unknown,6);
  const message = workloadMessage(load);
  assert.match(localCoach(message),/優先度の高い/);
  assert.match(message,/高30分、通常150分、低0分/);
  assert.doesNotMatch(message,/秘密|非公開|legacy/);
  assert.equal(reviewStats(state,task,today).input.goalMinutes,150);
});

import { partnerConfig, partnerView, selectSpecies, species, voices } from "../out/tests/domain/avatar/partner.js";

test("6種の初期性格と変更、未設定・不正データ、名前の扱い", () => {
  assert.deepEqual(species.options.map(id => selectSpecies(id).personalityId),
    ["cheer","relaxed","analytic","gentle","strategic","steady"]);
  assert.equal(partnerConfig(undefined),null);
  assert.equal(partnerConfig(selectSpecies("dog","  ")).name,"犬");
  assert.equal(partnerView(selectSpecies("cat","a".repeat(25))),null);
  assert.equal(partnerView({...selectSpecies("cat"),personalityId:"unknown"}),null);
  const changed = {...selectSpecies("cat"," ミケ "),personalityId:"gentle"};
  assert.equal(partnerView(changed).voice,voices.gentle);
  assert.deepEqual(partnerConfig(changed),{...changed,name:"ミケ",equipmentBySlot:{}});
});

test("相談には固定の話し方だけを加え、名前・動物・任意指示を受け付けない", async () => {
  process.env.GOAL_AI_PROVIDER = "gemini";
  process.env.GEMINI_MODEL = "test-model";
  const message = "習慣を続けたい";
  const input = {message,externalProvider:"gemini",toneId:"analytic"};
  for (const extra of [{speciesId:"owl"},{name:"秘密の名前"},{toneId:"任意の指示"}]) {
    assert.equal(coachInput.safeParse({...input,...extra}).success,false);
  }
  reply = () => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({reply:"一歩ずつ進みましょう。"})}]}}]});
  const result = await generateCoach(coachInput.parse(input));
  assert.equal(result.source,"gemini");
  const prompt = JSON.parse(calls.at(-1).init.body).contents[0].parts[0].text;
  assert.ok(prompt.includes(voices.analytic.tone));
  assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)),{message});
  assert.doesNotMatch(prompt,/analytic|owl|秘密の名前/);
});
