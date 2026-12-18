"use client";

import { useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { hasGoalLog, rewardLabel, suggestSize, trophies, type GoalSize } from "@/domain/goals/rewards";
import { formatLocalDate } from "@/domain/tasks/schedule";
import type { Goal } from "@/domain/types";
import { GoalSizePicker } from "./GoalSizePicker";

export function FinalReward({goal}: {goal:Goal}) {
  const { snapshot, completeGoal, updateGoal } = useGoalStore();
  const [choice, choose] = useState<GoalSize>();
  const [message, show] = useState("");
  const trophy = trophies(snapshot).find(t => t.sourceId === goal.id);
  const completed = goal.status === "completed";
  const excluded = goal.rewardExcluded || (completed && !goal.rewardSize);
  const suggested = suggestSize(formatLocalDate(new Date(goal.createdAt)),goal.deadline,
    snapshot.tasks.filter(t => t.goalId === goal.id && !t.deletedAt));
  const size = goal.rewardSize ?? choice ?? suggested;
  const eligible = !excluded && !trophy && hasGoalLog(snapshot,goal.id);
  const summary = trophy ? "この目標の報酬は受け取り済みです。"
    : excluded ? "制度導入前に達成済みのため報酬対象外です。"
    : eligible ? "初回達成報酬 " + rewardLabel(size)
    : "タスク達成記録がないため、今回は報酬なしです。";
  function finish() {
    if (!window.confirm(`達成条件を満たしましたか？\n${goal.criterion || goal.title}\n\n${summary}\n達成済みにすると、この目標のタスクは停止します。`)) return;
    completeGoal(goal,size,saved => {
      if (!saved) return show("保存できませんでした。再度お試しください。");
      if (eligible && !trophies(saved).some(t => t.sourceId === goal.id)) {
        show("達成を記録しましたが、報酬は確認できません。対象タスクとDBの移行状況を確認してください。");
      } else show("");
    });
  }
  return <div className="w-full space-y-3 text-sm">
    {trophy && <div className="rounded-xl bg-amber-50 p-4 text-amber-950">
      <p className="font-bold">🏆 {trophy.goalSize} トロフィー · {new Date(trophy.createdAt).toLocaleDateString("ja-JP")}</p>
      <p>獲得済み　{trophy.expDelta} EXP / {trophy.coinDelta} Coin</p>
    </div>}
    {!completed && !goal.rewardSize && !excluded && !trophy &&
      <GoalSizePicker value={size} suggested={suggested} change={choose} />}
    {!trophy && <p>{summary}</p>}
    {message && <p role="alert">{message}</p>}
    <button onClick={() => {
      if (completed) { show(""); updateGoal(goal.id,{status:"active"}); }
      else finish();
    }} className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white">
      {completed ? "目標を再開する" : "目標を達成済みにする"}
    </button>
  </div>;
}
