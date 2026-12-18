import { rewardLabel, sizes, type GoalSize } from "@/domain/goals/rewards";

export function GoalSizePicker({ value, suggested, change }: {
  value: GoalSize; suggested: GoalSize; change: (value: GoalSize) => void;
}) {
  return <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
    <label className="block font-semibold">目標の規模と初回達成報酬
      <select className="mt-2 block w-full rounded-lg border bg-white p-2" value={value}
        onChange={event => change(event.target.value as GoalSize)}>
        {sizes.map(size => <option key={size} value={size}>{rewardLabel(size)}</option>)}
      </select>
    </label>
    <p>規模の目安は {suggested} です。期限とタスクの所要時間・難易度をもとに、実際の負担に合わせて選んでください。</p>
    <p>確定後は変更できません。報酬にはこの目標のタスク達成記録が1件以上必要です。</p>
  </div>;
}
