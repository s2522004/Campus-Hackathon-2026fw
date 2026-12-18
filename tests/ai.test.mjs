import test from "node:test";
import assert from "node:assert/strict";
import { generateFollowUpQuestions, generateGoalPlan } from "../out/tests/lib/ai/planner.js";
import { questionsResponseSchema, aiProposedPlanSchema, editedPlanSchema, planRequestSchema } from "../out/tests/lib/ai/schemas.js";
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

test("明示した接続先だけを使い、429・タイムアウト・不正な出力は再送せずローカル案に戻る", async () => {
  const plan = await generateGoalPlan(input);
  for (const provider of ["gemini", "openai"]) {
    process.env.GOAL_AI_PROVIDER = provider;
    const response = text => Response.json(provider === "gemini"
      ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] });
    reply = () => response(JSON.stringify(plan));
    assert.equal((await generateGoalPlan(input)).source, provider);
    const { url, init } = calls.at(-1);
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(new URL(url).hostname, provider === "gemini" ? "generativelanguage.googleapis.com" : "api.openai.com");
    for (reply of [() => new Response(null, { status: 429 }), () => { throw new Error("Timeout"); },
      () => response("{"), () => response(JSON.stringify({ ...plan, exp: 999 }))]) {
      const count = calls.length;
      assert.equal((await generateGoalPlan(input)).source, "local-fallback");
      assert.equal(calls.length, count + 1);
    }
  }
});
