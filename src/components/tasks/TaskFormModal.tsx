"use client";

import { formatLocalDate } from "@/domain/tasks/schedule";
import React, { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Milestone, Task, TaskEvaluation, TaskFrequencyType } from "@/domain/types";
import { defaultEvaluation } from "@/domain/progression/evaluation";
import { defaultTags } from "@/domain/progression/conditions";
import { ConditionFields } from "./ConditionFields";
import { EvaluationFields } from "./EvaluationFields";

interface TaskFormModalProps {
  habit?: boolean;
  milestones?: Milestone[];
  initialTask?: Task | null;
  onSubmit: (values: {
    milestoneId: string | null;
    title: string;
    description: string;
    schedule?: Task["schedule"];
    target?: Task["target"];
    frequencyType: TaskFrequencyType;
    dueDate: string | null;
    evaluation?: TaskEvaluation;
    conditionTags: NonNullable<Task["conditionTags"]>;
  }) => void;
  onClose: () => void;
}

export function TaskFormModal({
  habit = false,
  milestones = [],
  initialTask,
  onSubmit,
  onClose,
}: TaskFormModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [conditionTags, setConditionTags] = useState(initialTask?.conditionTags ?? defaultTags(habit));
  const [milestoneId, setMilestoneId] = useState(initialTask?.milestoneId ?? "");
  const [title, setTitle] = useState(initialTask?.title ?? "");
  const [description, setDescription] = useState(initialTask?.description ?? "");
  const [numeric, setNumeric] = useState(!!initialTask?.target);
  const rule = initialTask?.schedule;
  const [mode, setMode] = useState<string>(rule?.weekdays ? "weekdays" : rule?.interval ? "interval" :
    rule?.monthDay ? "monthly" : initialTask?.frequencyType ?? "daily");
  const frequencyType: TaskFrequencyType = mode === "weekly" || mode === "once" || mode === "deadline" ? mode : "daily";
  const [start, setStart] = useState(rule?.start ?? formatLocalDate(initialTask ? new Date(initialTask.createdAt) : new Date()));
  const [days, setDays] = useState(rule?.weekdays ?? []);
  const [labels, setLabels] = useState(rule?.labels?.join("、") ?? "");
  const names = labels.split(/[,、]/).map(x => x.trim()).filter(Boolean);
  const invalid = (mode === "weekdays" && !days.length) ||
    (frequencyType === "daily" && (names.length > 24 || new Set(names).size !== names.length));
  const field = "block mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 font-normal";
  const [dueDate, setDueDate] = useState(initialTask?.dueDate ?? "");
  const [evaluation, setEvaluation] = useState<TaskEvaluation | undefined>(
    initialTask ? initialTask.evaluation : defaultEvaluation
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || invalid) return;
    const data = new FormData(e.currentTarget as HTMLFormElement);
    const schedule = frequencyType === "once" || frequencyType === "deadline" ? undefined : {
      start, end: String(data.get("end") || "") || undefined,
      weekdays: mode === "weekdays" ? days : undefined,
      interval: mode === "interval" ? Number(data.get("count")) : undefined,
      monthDay: mode === "monthly" ? Number(data.get("count")) : undefined,
      weeklyCount: mode === "weekly" ? Number(data.get("count")) : undefined,
      labels: frequencyType === "daily" && names.length ? names : undefined,
    };
    onSubmit({
      milestoneId: milestones.some(m => m.id === milestoneId) ? milestoneId : null,
      title: title.trim(),
      description: description.trim(),
      frequencyType, schedule,
      target: numeric ? {
        operator: data.get("operator") as ">=" | "<=" | "=",
        value: Number(data.get("threshold")), unit: String(data.get("unit")).trim(),
      } : undefined,
      dueDate: frequencyType === "deadline" || frequencyType === "once" ? dueDate || null : null,
      evaluation, conditionTags,
    });
    onClose();
  };

  return (
    <dialog ref={dialog} aria-labelledby="task-form-title" onCancel={onClose}
      className="m-auto max-h-[90dvh] w-[min(94vw,28rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/60">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-2">
          <h3 id="task-form-title" className="text-base font-bold text-slate-900">
            {habit ? "日常習慣" : "タスク"}を{initialTask ? "編集" : "追加"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="grid size-11 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label htmlFor="task-name" className="mb-1 block text-xs font-semibold text-slate-600">
              {habit ? "習慣名" : "タスク名"} <span className="text-rose-500">*</span>
            </label>
            <input id="task-name"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：英単語を10個覚える"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-note" className="mb-1 block text-xs font-semibold text-slate-600">
              メモ（任意）
            </label>
            <textarea id="task-note"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="取り組み方やポイント"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {milestones.length > 0 && <label className="block text-xs font-semibold text-slate-600">
            中間目標
            <select value={milestoneId} onChange={e => setMilestoneId(e.target.value)}
              className="mt-1 w-full rounded-lg border p-2 text-sm">
              <option value="">指定しない</option>
              {milestones.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          </label>}
          <div className="grid gap-3">
            <div>
              <label htmlFor="task-frequency" className="mb-1 block text-xs font-semibold text-slate-600">
                頻度・種別
              </label>
              <select id="task-frequency"
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value)
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="daily">毎日</option>
                <option value="weekdays">曜日指定</option>
                <option value="weekly">週ごとの回数</option>
                <option value="monthly">毎月</option>
                <option value="interval">日数間隔</option>
                <option value="once">単発</option>
                <option value="deadline">期限付き</option>
              </select>
            </div>

          </div>

          {initialTask?.pendingFrequency && <p className="text-xs text-amber-800">
            頻度変更を予約中です。ここで予定を変更して保存すると予約が取り消されます。
          </p>}
          {(frequencyType === "daily" || frequencyType === "weekly") && (
            <fieldset className="space-y-3 rounded-xl bg-indigo-50/60 p-3 text-xs font-semibold text-slate-700">
              <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                <label>開始日<input required type="date" className={field} value={start} onChange={e => setStart(e.target.value)} /></label>
                <label>終了日（任意）<input type="date" name="end" className={field} min={start} defaultValue={rule?.end} /></label>
              </div>
              {mode === "weekdays" && <div className="flex flex-wrap gap-1">
                {[1,2,3,4,5,6,0].map(d => <button key={d} type="button" aria-pressed={days.includes(d)}
                  className="size-10 rounded-full bg-white aria-pressed:bg-indigo-600 aria-pressed:text-white"
                  onClick={() => setDays(days.includes(d) ? days.filter(x => x !== d) : [...days, d])}>{"日月火水木金土"[d]}</button>)}
              </div>}
              {["monthly","interval","weekly"].includes(mode) && <label className="block" key={mode}>
                {mode === "monthly" ? "毎月の実施日（該当日がない月はお休み）" : mode === "weekly" ? "週の回数（月曜始まり）" : "何日ごとに実施しますか？"}
                <input name="count" type="number" min={1} required max={mode === "monthly" ? 31 : mode === "weekly" ? 24 : undefined}
                  defaultValue={mode === "monthly" ? rule?.monthDay ?? 1 : mode === "weekly" ? rule?.weeklyCount ?? 1 : rule?.interval ?? 2} className={field}/>
              </label>}
              {frequencyType === "daily" && <label className="block">時間帯（空欄なら1日1回）
                <input value={labels} onChange={e => setLabels(e.target.value)} placeholder="例：朝、夜" className={field}/>
              </label>}
              {invalid && <p role="alert">曜日を選び、時間帯は重複なしで24個以内にしてください。</p>}
            </fieldset>
          )}

          {(frequencyType === "deadline" || frequencyType === "once") && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                期限日（任意）
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <fieldset className="space-y-2 text-sm">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={numeric} onChange={e => setNumeric(e.target.checked)}/>
              数値で達成を確認する
            </label>
            {numeric && <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
              <label>目標値<input className={field} required type="number" step="any" name="threshold"
                min={-Number.MAX_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} defaultValue={initialTask?.target?.value}/></label>
              <label>単位<input className={field} required name="unit" pattern=".*\S.*" maxLength={20}
                placeholder="分、ページ" defaultValue={initialTask?.target?.unit}/></label>
              <label>条件<select className={field} name="operator" defaultValue={initialTask?.target?.operator}>
                <option value=">=">以上</option><option value="<=">以下</option><option value="=">ちょうど</option>
              </select></label>
            </div>}
          </fieldset>

          <ConditionFields value={conditionTags} onChange={setConditionTags}/>
          {evaluation ? <EvaluationFields value={evaluation} habit={habit}
            original={initialTask?.proposedEvaluation} onChange={setEvaluation}/> :
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              従来の報酬 {initialTask?.expReward} EXP
              <button type="button" className="ml-3 text-indigo-700" onClick={() => setEvaluation(defaultEvaluation)}>新ルールで再評価</button>
            </div>}

          <div className="flex flex-wrap justify-end gap-2 pt-2 [&_button]:min-h-11">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {initialTask ? "更新する" : "追加する"}
            </button>
          </div>
        </form>
    </dialog>
  );
}
