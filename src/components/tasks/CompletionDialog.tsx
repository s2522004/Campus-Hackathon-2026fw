"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Task, TaskLog } from "@/domain/types";
import { meetsTarget } from "@/domain/tasks/records";

export function CompletionDialog({ task, label, log, onCancel, onConfirm }: {
  task: Task; label: string; log?: TaskLog;
  onCancel: () => void; onConfirm: (actual?: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const target = !log && task.target;
  const actual = value.trim() ? Number(value) : undefined;
  const valid = !target || meetsTarget(target, actual);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} onCancel={onCancel} aria-labelledby="confirm-task"
    className="m-auto max-h-[90dvh] overflow-y-auto w-[min(92vw,26rem)] rounded-3xl p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (valid) onConfirm(actual); }}>
      <h2 id="confirm-task" className="text-lg font-bold">{log ? "完了を取り消しますか？" : "完了を記録しますか？"}</h2>
      <p className="break-words">{task.title} {label}</p>
      {log && <p className="text-sm">獲得した {log.expEarned} EXP を差し引きます。</p>}
      {target && <label className="block text-sm font-semibold">
        実績（目標 {target.value} {target.unit} {{">=":"以上","<=":"以下","=":"ちょうど"}[target.operator]}）
        <input required type="number" step="any" value={value} onChange={e => setValue(e.target.value)}
          className="mt-2 block w-full rounded-xl border border-slate-300 p-3"/>
        {value && !valid && <span role="status" className="text-amber-800">まだ条件を満たしていません。続きはあとで記録できます。</span>}
      </label>}
      <div className="flex flex-wrap justify-end gap-3 [&_button]:min-h-11">
        <button type="button" onClick={onCancel}>キャンセル</button>
        <button disabled={!valid} className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-40">
          {log ? "完了を取り消す" : "完了する"}
        </button>
      </div>
    </form>
  </dialog>;
}
