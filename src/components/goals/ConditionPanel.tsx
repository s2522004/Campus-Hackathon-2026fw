import { axes, conditionBand, conditionLabels, type ConditionState } from "@/domain/progression/conditions";

export function ConditionPanel({ state }: { state: ConditionState }) {
  return <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-base font-bold text-slate-900">アバターのコンディション</h2>
      <span className="shrink-0 text-sm font-bold text-teal-800">総合 {state.conditions.overall} / 100</span>
    </div>
    <p className="text-xs text-slate-600">{state.day} · {conditionBand(state.conditions.overall).label}</p>
    {axes.map(axis => {
      const active = state.activeAxes.includes(axis);
      const score = state.conditions[axis];
      return <div key={axis} className="space-y-1">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>{conditionLabels[axis]}</span>
          <span>{active ? conditionBand(score).label + " · " + score + " / 100" : "集計対象外"}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          {active && <div className="h-full rounded-full bg-teal-600" style={{width: score + "%"}}/>}
        </div>
      </div>;
    })}
    <p className="text-xs leading-5 text-slate-500">ゲーム内の一時的な状態です。健康状態や人柄を評価するものではありません。休息日は低下しません。</p>
  </section>;
}
