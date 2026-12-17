import { useState } from "react";
import type { Milestone } from "@/domain/types";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { createId } from "@/lib/storage/localRepository";

export function MilestoneList({ items, goalId, disabled }: {
  items: Milestone[]; goalId: string; disabled: boolean;
}) {
  const { editMilestone } = useGoalStore();
  const [edit, setEdit] = useState<Milestone | "new" | null>(null);
  const current = edit === "new" ? null : edit;
  const input = "mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-normal";
  return (
    <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">中間目標 <span className="ml-2 text-sm text-slate-500">
          {items.filter(m => m.status === "completed").length} / {items.length}
        </span></h2>
        {!disabled && !edit && <button className="rounded-xl bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700"
          onClick={() => setEdit("new")}>＋ 中間目標を追加</button>}
      </div>
      {edit && !disabled && <form key={current?.id ?? "new"} className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm font-semibold"
        onSubmit={e => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const title = String(values.get("title")).trim();
          if (!title) return;
          editMilestone(goalId, { type: "save", id: current?.id ?? createId("ms"), title,
            targetDate: String(values.get("date")) || null, criterion: String(values.get("criterion")) });
          setEdit(null);
        }}>
        <label className="block">中間目標
          <input className={input} name="title" required pattern=".*\S.*" maxLength={150}
            defaultValue={current?.title} placeholder="例：発表の原稿を完成させる" />
        </label>
        <label className="block">達成条件（任意）
          <input className={input} name="criterion" maxLength={300} defaultValue={current?.criterion} />
        </label>
        <label className="block">期限（任意）
          <input className={input} name="date" type="date" defaultValue={current?.targetDate ?? ""} />
        </label>
        <button className="rounded-xl bg-indigo-600 px-4 py-2 text-white">保存</button>
        <button type="button" className="ml-3 p-2" onClick={() => setEdit(null)}>キャンセル</button>
      </form>}
      {!items.length && !edit && <p className="text-sm text-slate-500">途中で確認したい成果を登録できます。</p>}
      {items.map((item, index) => {
        const done = item.status === "completed";
        return <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
          <div className="min-w-0 break-words">
            <p className="text-xs font-semibold text-indigo-700">{index + 1} · {done ? "達成済み" : "未達成"} {item.targetDate}</p>
            <p className="mt-1 font-bold">{item.title}</p>
            {item.criterion && <p className="text-slate-600">達成条件：{item.criterion}</p>}
          </div>
          {!disabled && !edit && <div className="flex flex-wrap">
            <button className="p-2 font-semibold text-emerald-700" onClick={() => {
              if (window.confirm(done ? "この中間目標の達成を取り消しますか？" : `達成条件を満たしましたか？\n${item.criterion || item.title}`))
                editMilestone(goalId, { type: "toggle", id: item.id });
            }}>{done ? "取り消す" : "達成する"}</button>
            {!done && <button className="p-2" onClick={() => setEdit(item)}>編集</button>}
            <button className="p-2 text-rose-700" onClick={() => {
              if (window.confirm("この中間目標を削除しますか？ 関連タスクと記録は残ります。"))
                editMilestone(goalId, { type: "remove", id: item.id });
            }}>削除</button>
          </div>}
        </div>;
      })}
    </section>
  );
}
