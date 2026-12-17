import type { GoalPriority } from "@/domain/types";
import { priorities } from "@/domain/goals/management";

export function GoalFields({ priority, criterion, onPriority, onCriterion }: {
  priority: GoalPriority; criterion: string;
  onPriority: (value: GoalPriority) => void; onCriterion: (value: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
      <label className="text-sm font-semibold text-slate-700">達成条件（任意）
        <input className="mt-1.5 block w-full rounded-xl border border-slate-200 px-3 py-3 font-normal"
          maxLength={300} value={criterion} onChange={e => onCriterion(e.target.value)}
          placeholder="例：英語で5分間の発表を終える" />
        <span className="mt-1 block text-xs font-normal text-slate-500">空欄の場合は目標名を見て達成を確認します。</span>
      </label>
      <label className="text-sm font-semibold text-slate-700">優先度
        <select className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3 py-3"
          value={priority} onChange={e => onPriority(e.target.value as GoalPriority)}>
          {Object.entries(priorities).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
    </div>
  );
}
