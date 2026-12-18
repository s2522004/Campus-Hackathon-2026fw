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
    reply = () => response(JSON.stringify(plan));
    assert.equal((await generateGoalPlan(approved)).source, provider);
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
