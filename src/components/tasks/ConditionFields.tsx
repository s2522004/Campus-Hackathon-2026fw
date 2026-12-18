import { axes, conditionLabels, type ConditionAxis } from "@/domain/progression/conditions";

export function ConditionFields({ value, onChange, suggested = [] }: {
  value: ConditionAxis[];
  suggested?: ConditionAxis[];
  onChange: (next: ConditionAxis[]) => void;
}) {
  return <fieldset className="w-full space-y-2 text-xs">
    <legend className="font-semibold text-slate-700">アバターに反映する項目（複数選択可）</legend>
    {suggested.some(axis => axis !== "goalEngagement") && (
      <p className="text-slate-600">「候補」の項目はチェックすると反映されます。未達成時にはスコアが下がることがあります。</p>
    )}
    <div className="flex flex-wrap gap-2">
      {axes.map(axis => <label key={axis} className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 has-[:checked]:border-teal-400 has-[:checked]:bg-teal-50">
        <input type="checkbox" className="accent-teal-700" checked={value.includes(axis)}
          onChange={e => onChange(e.target.checked ? [...value, axis] : value.filter(item => item !== axis))}/>
        {conditionLabels[axis]}
        {axis !== "goalEngagement" && suggested.includes(axis) &&
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-800">候補</span>}
      </label>)}
    </div>
    <p className="leading-5 text-slate-500">選んだ項目だけが達成や未達成に応じて変化します。EXPやCoinの額は変わりません。</p>
  </fieldset>;
}
