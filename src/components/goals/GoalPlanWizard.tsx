"use client";

import React, { useEffect, useRef, useState } from "react";
import { previousGoal } from "@/domain/goals/continuation";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AiFollowUpQuestion,
  AiMilestoneDraft,
  AiTaskDraft,
  GoalCategory,
  GoalPriority,
  TaskFrequencyType,
} from "@/domain/types";
import { startTaskReview } from "@/lib/ai/taskSuggestions";
import { editedPlanSchema } from "@/lib/ai/schemas";
import { GoalSizePicker } from "./GoalSizePicker";
import { suggestSize, rewardLabel, type GoalSize } from "@/domain/goals/rewards";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { defaultEvaluation } from "@/domain/progression/evaluation";
import { defaultTags } from "@/domain/progression/conditions";
import { ConditionFields } from "@/components/tasks/ConditionFields";
import { EvaluationFields } from "@/components/tasks/EvaluationFields";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { GoalFields } from "./GoalFields";
import { createId } from "@/lib/storage/localRepository";

const CATEGORIES: { value: GoalCategory; label: string }[] = [
  { value: "study", label: "勉強・スキル" },
  { value: "certification", label: "資格取得" },
  { value: "fitness", label: "運動・筋トレ" },
  { value: "diet", label: "ダイエット・健康" },
  { value: "finance", label: "貯金・お金" },
  { value: "habit", label: "生活習慣" },
  { value: "other", label: "その他" },
];

type WizardStep = 1 | 2 | 3;

export function GoalPlanWizard({ provider }: { provider: "gemini" | "openai" | null }) {
  const [consent, setConsent] = useState<typeof provider>(null);
  const externalProvider = consent && consent === provider ? consent : undefined;
  const providerName = provider === "gemini" ? "Google Gemini" : "OpenAI";
  const router = useRouter();
  const { snapshot, saveGoalPlan, isHydrated } = useGoalStore();
  const from = useSearchParams().get("from");
  const previous = previousGoal(snapshot, from);

  const [priority, setPriority] = useState<GoalPriority>("normal");
  const [criterion, setCriterion] = useState("");
  const [step, setStep] = useState<WizardStep>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 1: 最小限の入力
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<GoalCategory>("study");
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState("");

  // Step 2: AIからの追加質問
  const [questions, setQuestions] = useState<AiFollowUpQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [questionSource, setQuestionSource] = useState("");
  const [questionReason, setQuestionReason] = useState("");
  const [planSource, setPlanSource] = useState("");
  const [planReason, setPlanReason] = useState("");

  // Step 3: ユーザーが編集・承認する計画ドラフト
  const [planSummary, setPlanSummary] = useState("");
  const [coachingNote, setCoachingNote] = useState("");
  const [milestones, setMilestones] = useState<AiMilestoneDraft[]>([]);
  const [tasks, setTasks] = useState<AiTaskDraft[]>([]);

  const [size, chooseSize] = useState<GoalSize>();
  const [aiSize, setAiSize] = useState<GoalSize>();
  const suggested = step === 3 && aiSize ? aiSize : suggestSize(formatLocalDate(), deadline, step === 3 ? tasks : []);
  const rewardSize = size ?? suggested;
  const submitting = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function submitPlan(plan: Parameters<typeof saveGoalPlan>[0]) {
    if (!isHydrated || submitting.current) return;
    if (!window.confirm(`目標の規模を ${rewardLabel(rewardSize)} で確定して登録しますか？登録後の規模変更はできません。`)) return;
    submitting.current = true;
    setErrorMsg(null);
    saveGoalPlan({ ...plan, rewardSize, previousGoalId: previous?.id }, goal => {
      if (mounted.current) router.push(`/goals/${goal.id}`);
    }, () => {
      submitting.current = false;
      setErrorMsg("端末に保存できませんでした。空き容量を確認して再試行してください。");
    });
  }

  const handleFetchQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isLoading) return;
    const button = (e.nativeEvent as SubmitEvent).submitter;
    if (button?.getAttribute("value") !== "ai") {
      submitPlan({ title, category, description, deadline: deadline || null,
        priority, criterion, milestones: [], tasks: [] });
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          category,
          deadline: deadline || null,
          externalProvider,
        }),
      });
      if (!res.ok) throw new Error("AI質問の取得に失敗しました");
      const data = await res.json();
      setQuestions(data.questions ?? []);
      setQuestionSource(data.source ?? "local-fallback");
      setQuestionReason(data.fallbackReason ?? "");

      // selectタイプの初期値補助
      const initialAnswers: Record<string, string> = {};
      for (const q of data.questions as AiFollowUpQuestion[]) {
        const same = questions.find(old => old.id === q.id && old.question === q.question);
        const answer = answers[q.id] ?? "";
        initialAnswers[q.id] = same && (q.inputType === "text" || q.options?.includes(answer)) ? answer : "";
      }
      setAnswers(initialAnswers);
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          category,
          deadline: deadline || null,
          externalProvider,
          answers,
          questionLabels: Object.fromEntries(questions.map(q => [q.id, q.question])),
          criterion: criterion.trim(),
        }),
      });
      if (!res.ok) throw new Error("計画の生成に失敗しました");
      const data = await res.json();
      setAiSize(data.suggestedSize);
      setPlanSummary(data.summary ?? "");
      setCoachingNote(data.coachingNote ?? "");
      setMilestones(data.milestones ?? []);
      setTasks((data.tasks ?? []).map(startTaskReview));
      setPlanSource(data.source ?? "local-fallback");
      setPlanReason(data.fallbackReason ?? "");
      setStep(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddDraftTask = () => {
    setTasks((prev) => [
      ...prev,
      {
        tempId: createId("draft_task"),
        milestoneTempId: milestones[0]?.tempId ?? null,
        title: "新しいタスク",
        description: "",
        frequencyType: "daily",
        dueDate: null,
        evaluation: defaultEvaluation,
      },
    ]);
  };

  const handleUpdateDraftTask = (
    tempId: string,
    patch: Partial<AiTaskDraft>
  ) => {
    setTasks((prev) =>
      prev.map((t) => (t.tempId === tempId ? { ...t, ...patch } : t))
    );
  };

  const handleRemoveDraftTask = (tempId: string) => {
    setTasks((prev) => prev.filter((t) => t.tempId !== tempId));
  };

  const handleAddDraftMilestone = () => {
    setMilestones((prev) => [
      ...prev,
      {
        tempId: createId("draft_ms"),
        title: "新しい中間目標",
        targetDate: null,
      },
    ]);
  };

  const handleApproveAndSave = () => {
    if (!tasks.length || [...tasks, ...milestones].some(item => !item.title.trim())) {
      setErrorMsg("タスクを1件以上残し、空欄の項目はタイトルを入力するか削除してください。");
      return;
    }
    const checked = editedPlanSchema.safeParse({ milestones, tasks });
    if (!checked.success) {
      const issue = checked.error.issues.find(i => i.code === "custom");
      setErrorMsg(issue?.message ?? "計画の日付・所要時間・評価を確認してください。");
      return;
    }
    submitPlan({
      priority, criterion,
      title: title.trim(),
      category,
      description: description.trim(),
      deadline: deadline || null,
      answers,
      ...checked.data,
    });
  };

  if (!isHydrated) return <p role="status">目標を読み込んでいます…</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {from && <p className="break-words rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
        {previous ? `「${previous.title}」の次の目標です。登録すると両方の目標から行き来できます。`
          : "元の達成済み目標が見つからないため、独立した目標として登録します。"}
      </p>}
      {step !== 1 && <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between text-xs font-semibold sm:text-sm">
          <StepBadge num={1} active={false} done label="目標を入力" />
          <div className="mx-2 h-0.5 flex-1 bg-slate-200" />
          <StepBadge num={2} active={step === 2} done={step > 2} label="AIの質問に回答" />
          <div className="mx-2 h-0.5 flex-1 bg-slate-200" />
          <StepBadge num={3} active={step === 3} done={false} label="編集して承認" />
        </div>
      </div>}

      {errorMsg && step !== 3 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* STEP 1: 目標の最小入力 */}
      {step === 1 && (
        <form
          onSubmit={handleFetchQuestions}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              どんな目標を達成したいですか？
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              自分で登録すると、次の画面で中間目標やタスクを追加できます。
            </p>
          </div>

          <div>
            <label htmlFor="goal-title" className="mb-1.5 block text-sm font-semibold text-slate-700">
              達成したい目標 <span className="text-rose-500">*</span>
            </label>
            <input id="goal-title"
              type="text"
              required
              maxLength={150}
              value={title}
              onChange={e => { setConsent(null); setAnswers({}); setTitle(e.target.value); }}
              placeholder="例：TOEIC 700点を取る / 英語で発表する / 毎日15分読書する"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="goal-category" className="mb-1.5 block text-sm font-semibold text-slate-700">
                ジャンル
              </label>
              <select id="goal-category"
                value={category}
                onChange={e => { setConsent(null); setCategory(e.target.value as GoalCategory); setAnswers({}); }}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="goal-deadline" className="mb-1.5 block text-sm font-semibold text-slate-700">
                目標期限（任意）
              </label>
              <input id="goal-deadline"
                type="date"
                value={deadline}
                onChange={e => { setConsent(null); setAnswers({}); setDeadline(e.target.value); }}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="goal-description" className="mb-1.5 block text-sm font-semibold text-slate-700">
              補足メモ（任意）
            </label>
            <textarea id="goal-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="モチベーションや気になっていることなど（書かなくても進めます）"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <GoalFields priority={priority} criterion={criterion} onPriority={setPriority} onCriterion={setCriterion} />
          <GoalSizePicker value={rewardSize} suggested={suggested} change={chooseSize} />
          {provider ? (
            <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-slate-700">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={!!externalProvider} disabled={isLoading}
                  onChange={e => setConsent(e.target.checked ? provider : null)} />
                この目標の質問・計画作成に{providerName}を使う
              </label>
              <p>質問作成時に目標名・ジャンル・期限を送ります。計画作成時には達成条件と回答した質問文・回答も送ります。補足メモとアカウント情報は送りません。</p>
              <p>個人情報は入力しないでください。チェックを外すと外部送信なしで提案を作成します。</p>
            </div>
          ) : <p className="text-xs text-slate-600">ローカルで提案を作成します。外部AIへの送信はありません。</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="submit" value="manual" disabled={isLoading || !title.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              自分で目標を登録する
            </button>
            <button
              type="submit" value="ai"
              disabled={isLoading || !title.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 px-3 py-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  AIが分析中...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  AIに計画づくりを手伝ってもらう
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: AIからの追加質問 */}
      {step === 2 && (
        <form
          onSubmit={handleGeneratePlan}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                あなたに合わせた計画を作るための質問
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                答えられる範囲で選んでください。未回答のままでも進めます。
              </p>
            </div>
            <SourceBadge source={questionSource} />
          </div>

          {externalProvider && (
            <div className="rounded-xl bg-indigo-50 p-3 text-sm text-slate-700">
              {questionReason && <p role="status">{questionReason}ローカルの質問を表示しています。</p>}
              <p>計画作成時に{providerName}へ目標名・ジャンル・期限・達成条件・回答した質問文と回答を送ります。</p>
              <button type="button" className="mt-2 underline" disabled={isLoading}
                onClick={() => setConsent(null)}>以降は外部に送らずローカルで作成する</button>
            </div>
          )}
          <div className="space-y-4">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-4"
              >
                <label htmlFor={`goal-question-${idx}`} className="mb-2 block text-sm font-semibold text-slate-800">
                  Q{idx + 1}. {q.question}
                </label>
                {q.inputType === "select" && q.options && q.options.length > 0 ? (
                  <select
                    id={`goal-question-${idx}`}
                    value={answers[q.id] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">{q.placeholder || "選択してください"}</option>
                    {q.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    id={`goal-question-${idx}`}
                    value={answers[q.id] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder={q.placeholder}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => { setErrorMsg(null); setStep(1); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              戻る
            </button>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  タスク案を生成中...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  計画案を作成する
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: AI提案の編集・承認 */}
      {step === 3 && (
        <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                AIからの提案を確認・調整しよう
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                まだ保存されていません。内容を調整し、承認すると目標とタスクをまとめて登録します。
              </p>
            </div>
            <SourceBadge source={planSource} />
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm text-slate-700">
            {externalProvider && planSource === "local-fallback" && (
              <p role="status" className="mb-2 text-amber-900">{planReason}ローカル案を表示しています。「質問に戻る」から回答を確認して再試行できます。</p>
            )}
            <p className="font-semibold text-indigo-900">{planSummary}</p>
            {coachingNote && (
              <p className="mt-1.5 text-xs text-indigo-700">💡 {coachingNote}</p>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="font-semibold">{title}（期限 {deadline || "なし"}）</h3>
            <GoalFields priority={priority} criterion={criterion} onPriority={setPriority} onCriterion={setCriterion} />
            {aiSize && <p className="text-sm text-indigo-700">AIの規模案は {aiSize} です。最終的な規模は自分で選べます。</p>}
            <GoalSizePicker value={rewardSize} suggested={suggested} change={chooseSize} />
            <details className="text-sm text-slate-600">
              <summary className="cursor-pointer">回答を確認する</summary>
              {questions.map(q => <p className="mt-2 break-words" key={q.id}>{q.question}　{answers[q.id] || "未回答"}</p>)}
            </details>
          </div>

          {/* 中間目標の編集 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">中間目標（マイルストーン）</h3>
              <button
                type="button"
                onClick={handleAddDraftMilestone}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                中間目標を追加
              </button>
            </div>
            <div className="space-y-2">
              {milestones.map((ms, idx) => (
                <div key={ms.tempId} className="flex flex-wrap items-center gap-2">
                  <span className="w-6 text-center text-xs font-bold text-slate-400">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    aria-label={`中間目標${idx + 1}の名前`}
                    value={ms.title}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((m) =>
                          m.tempId === ms.tempId ? { ...m, title: e.target.value } : m
                        )
                      )
                    }
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <input type="date" aria-label={`中間目標${idx + 1}の期限`} value={ms.targetDate ?? ""}
                    className="max-w-full rounded-lg border border-slate-200 px-2 py-2 text-sm"
                    onChange={e => {
                      const targetDate = e.target.value || null;
                      setMilestones(prev => prev.map(m => m.tempId === ms.tempId ? { ...m, targetDate } : m));
                    }} />
                  <button
                    type="button"
                    onClick={() => {
                      setMilestones(prev => prev.filter(m => m.tempId !== ms.tempId));
                      setTasks(prev => prev.map(t => t.milestoneTempId === ms.tempId
                        ? { ...t, milestoneTempId: null } : t));
                    }}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="中間目標を削除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* タスク案の編集 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">
                日々のタスク案（編集・追加・削除可能）
              </h3>
              <button
                type="button"
                onClick={handleAddDraftTask}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                タスクを追加
              </button>
            </div>

            <div className="space-y-3">
              {tasks.map((task, index) => (
                <div
                  key={task.tempId}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="text"
                      aria-label={`タスク${index + 1}の名前`}
                      value={task.title}
                      onChange={(e) =>
                        handleUpdateDraftTask(task.tempId, { title: e.target.value })
                      }
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftTask(task.tempId)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="タスクを削除"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    aria-label={`タスク${index + 1}の補足メモ`}
                    value={task.description}
                    onChange={(e) =>
                      handleUpdateDraftTask(task.tempId, {
                        description: e.target.value,
                      })
                    }
                    placeholder="補足メモ（任意）"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 focus:border-indigo-500 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="flex items-center gap-1.5 text-xs text-slate-600">
                      <span>頻度:</span>
                      <select
                        value={task.frequencyType}
                        onChange={(e) =>
                          handleUpdateDraftTask(task.tempId, {
                            frequencyType: e.target.value as TaskFrequencyType,
                            dueDate: e.target.value === "deadline" ? task.dueDate ?? (deadline || null) : null,
                          })
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="daily">毎日</option>
                        <option value="weekly">毎週</option>
                        <option value="once">単発</option>
                        <option value="deadline">期限付き</option>
                      </select>
                    </label>

                    {task.frequencyType === "deadline" && (
                      <label className="text-xs text-slate-700">期限（必須）
                        <input type="date" value={task.dueDate ?? ""}
                          onChange={e => handleUpdateDraftTask(task.tempId, { dueDate: e.target.value || null })}
                          className="ml-2 rounded-md border border-slate-200 p-1" />
                      </label>
                    )}
                    <label className="min-w-0 text-xs text-slate-700">中間目標
                      <select value={task.milestoneTempId ?? ""}
                        onChange={e => handleUpdateDraftTask(task.tempId, { milestoneTempId: e.target.value || null })}
                        className="block max-w-full rounded-md border border-slate-200 p-1">
                        <option value="">指定なし</option>
                        {milestones.map(m => <option key={m.tempId} value={m.tempId}>{m.title}</option>)}
                      </select>
                    </label>
                    <ConditionFields value={task.conditionTags ?? defaultTags(false)} suggested={task.proposedConditionTags}
                      onChange={conditionTags => handleUpdateDraftTask(task.tempId, { conditionTags })}/>
                    {task.proposedEvaluation && (
                      <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>提案時　{task.proposedEvaluation.minutes}分・難易度 {task.proposedEvaluation.difficulty}・貢献度 {task.proposedEvaluation.contribution}</span>
                        <button type="button" className="font-medium text-indigo-700 underline"
                          onClick={() => handleUpdateDraftTask(task.tempId, { evaluation: task.proposedEvaluation })}>
                          評価だけ提案に戻す
                        </button>
                      </div>
                    )}
                    <EvaluationFields value={task.evaluation} original={task.proposedEvaluation}
                      onChange={evaluation => handleUpdateDraftTask(task.tempId, { evaluation })}/>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button type="button" className="text-sm text-slate-600 underline"
              onClick={() => {
                setConsent(null); setTasks([]); setMilestones([]); setErrorMsg(null); setStep(1);
              }}>提案を破棄して目標入力に戻る</button>
            <button
              type="button"
              onClick={() => { setErrorMsg(null); setStep(2); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              質問に戻る
            </button>

            {errorMsg && <p role="alert" className="text-sm text-rose-700">{errorMsg}</p>}
            <button
              type="button"
              onClick={handleApproveAndSave}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              この計画を承認してスタート！
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepBadge({
  num,
  active,
  done,
  label,
}: {
  num: number;
  active: boolean;
  done: boolean;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
          done
            ? "bg-emerald-500 text-white"
            : active
            ? "bg-indigo-600 text-white"
            : "bg-slate-100 text-slate-400"
        }`}
      >
        {done ? "✓" : num}
      </span>
      <span className={active ? "text-slate-900" : "text-slate-500"}>
        {label}
      </span>
    </div>
  );
}

function SourceBadge({ source }: { source: string }) {
  const isFallback = source === "local-fallback";
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
        isFallback
          ? "bg-amber-50 text-amber-700"
          : "bg-indigo-50 text-indigo-700"
      }`}
    >
      {isFallback ? "ローカルの提案" : `AI: ${source}`}
    </span>
  );
}
