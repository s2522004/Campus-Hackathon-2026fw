import type { TaskEvaluation } from "@/domain/types";
import { largeChange, taskExp } from "@/domain/progression/evaluation";

export function EvaluationFields({ value, original, habit, onChange }: {
  value: TaskEvaluation;
  original?: TaskEvaluation;
  habit?: boolean;
  onChange: (next: TaskEvaluation) => void;
}) {
  const valid = Number.isSafeInteger(value.minutes) && value.minutes >= 0;
  const field = "mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm";
  return <fieldset className="w-full space-y-3 rounded-xl bg-indigo-50/60 p-3 text-xs text-slate-700">
    <div className="flex items-center justify-between font-semibold">
      <span>1回分の評価</span>
      <output aria-live="polite" className="text-base text-indigo-700">{valid ? "+" + taskExp(value) + " EXP" : "—"}</output>
    </div>
    <div className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-3">
      <label>所要時間（分）
        <input className={field} type="number" min={0} max={Number.MAX_SAFE_INTEGER} required
          value={Number.isNaN(value.minutes) ? "" : value.minutes}
          onChange={e => onChange({ ...value, minutes: e.target.valueAsNumber })}/>
      </label>
      {(["difficulty","contribution"] as const).map(key => <label key={key}>
        {key === "difficulty" ? "難易度" : habit ? "重要度" : "貢献度"}
        <select className={field} value={value[key]} onChange={e => onChange({ ...value, [key]: Number(e.target.value) })}>
          {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} / 5</option>)}
        </select>
      </label>)}
    </div>
    {!valid && <p role="alert">時間は0以上の整数で入力してください。</p>}
    <label className="block">評価の理由（任意）
      <input className={field} maxLength={200} value={value.reason ?? ""} onChange={e => onChange({ ...value, reason:e.target.value })}/>
    </label>
    {original && valid && largeChange(original,value) && <p role="status" className="rounded-lg bg-amber-50 p-2 text-amber-900">
      提案時の評価（{original.minutes}分・難易度{original.difficulty}・{habit ? "重要度" : "貢献度"}{original.contribution}、{taskExp(original)} EXP）から大きく変わりました。内容に合っているか確認してください。
    </p>}
  </fieldset>;
}
