"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import type { Milestone, Task, TaskDifficulty, TaskFrequencyType } from "@/domain/types";
import { resolveDefaultExp } from "@/domain/progression/rules";

interface TaskFormModalProps {
  milestones?: Milestone[];
  initialTask?: Task | null;
  onSubmit: (values: {
    milestoneId: string | null;
    title: string;
    description: string;
    frequencyType: TaskFrequencyType;
    dueDate: string | null;
    difficulty: TaskDifficulty;
    expReward: number;
  }) => void;
  onClose: () => void;
}

export function TaskFormModal({
  milestones = [],
  initialTask,
  onSubmit,
  onClose,
}: TaskFormModalProps) {
  const [milestoneId, setMilestoneId] = useState(initialTask?.milestoneId ?? "");
  const [title, setTitle] = useState(initialTask?.title ?? "");
  const [description, setDescription] = useState(initialTask?.description ?? "");
  const [frequencyType, setFrequencyType] = useState<TaskFrequencyType>(
    initialTask?.frequencyType ?? "daily"
  );
  const [dueDate, setDueDate] = useState(initialTask?.dueDate ?? "");
  const [difficulty, setDifficulty] = useState<TaskDifficulty>(
    initialTask?.difficulty ?? "normal"
  );
  const [expReward, setExpReward] = useState<number>(
    initialTask?.expReward ?? resolveDefaultExp("normal")
  );

  const handleDifficultyChange = (nextDiff: TaskDifficulty) => {
    setDifficulty(nextDiff);
    if (!initialTask) {
      setExpReward(resolveDefaultExp(nextDiff));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSubmit({
      milestoneId: milestones.some(m => m.id === milestoneId) ? milestoneId : null,
      title: title.trim(),
      description: description.trim(),
      frequencyType,
      dueDate: frequencyType === "deadline" || frequencyType === "once" ? dueDate || null : null,
      difficulty,
      expReward: Math.max(0, Number(expReward) || 0),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {initialTask ? "タスクを編集" : "タスクを追加"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              タスク名 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：英単語を10個覚える"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              メモ（任意）
            </label>
            <textarea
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                頻度・種別
              </label>
              <select
                value={frequencyType}
                onChange={(e) =>
                  setFrequencyType(e.target.value as TaskFrequencyType)
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="daily">毎日</option>
                <option value="weekly">毎週</option>
                <option value="once">単発</option>
                <option value="deadline">期限付き</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                難易度
              </label>
              <select
                value={difficulty}
                onChange={(e) =>
                  handleDifficultyChange(e.target.value as TaskDifficulty)
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="easy">かんたん</option>
                <option value="normal">ふつう</option>
                <option value="hard">チャレンジ</option>
              </select>
            </div>
          </div>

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

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              獲得EXP
            </label>
            <input
              type="number"
              min={0}
              max={500}
              value={expReward}
              onChange={(e) => setExpReward(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
      </div>
    </div>
  );
}
