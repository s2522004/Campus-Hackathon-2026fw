"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, Palette, X } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { defaultInk, inks, readableInk, validInk } from "@/domain/journal";

export function ThemePicker() {
  const { snapshot, saveInk } = useGoalStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<string>();
  const [error, fail] = useState(false);
  const saved = validInk(snapshot.ink) ? snapshot.ink : defaultInk;
  const color = draft ?? saved;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.journal = "on";
    root.style.setProperty("--ink",readableInk(color));
    root.style.setProperty("--pigment",color);
    return () => {
      delete root.dataset.journal;
      root.style.removeProperty("--ink");
      root.style.removeProperty("--pigment");
    };
  },[color]);

  function close() {
    dialog.current?.close();
    setDraft(undefined);
    fail(false);
  }

  return <>
    <button type="button" title="テーマカラー" aria-label="テーマカラー" aria-haspopup="dialog"
      className="grid size-11 place-items-center rounded-xl text-indigo-700 hover:bg-indigo-50"
      onClick={() => { setDraft(saved); dialog.current?.showModal(); }}>
      <Palette className="size-5" />
    </button>
    <dialog ref={dialog} aria-labelledby="ink-title" onCancel={close}
      className="m-auto max-h-[90dvh] w-[min(94vw,25rem)] overflow-auto rounded-2xl border border-indigo-100 bg-[#fffefa] p-5 shadow-xl backdrop:bg-black/25">
      <div className="flex items-center justify-between">
        <h2 id="ink-title" className="journal-title text-xl font-bold text-indigo-900">手帳の色を選ぶ</h2>
        <button className="grid size-11 place-items-center" aria-label="閉じる" onClick={close}><X size={20}/></button>
      </div>
      <div className="my-4 grid grid-cols-3 gap-2">
        {inks.map(([name,hex]) => <button key={hex} aria-pressed={hex===color} onClick={() => setDraft(hex)}
          className="grid justify-items-center gap-1.5 rounded-xl border border-transparent py-3 text-sm font-semibold aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50">
          <span className="grid size-9 place-items-center rounded-full text-white" style={{background:hex}}>
            {hex===color && <Check size={18}/>}
          </span>{name}
        </button>)}
      </div>
      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 text-sm">
        好きな色 <span className="ml-auto font-mono uppercase">{color}</span>
        <input type="color" aria-label="好きな色" value={color} onChange={e => setDraft(e.target.value)} className="size-12 cursor-pointer bg-transparent p-1"/>
      </label>
      <p className="my-4 text-xs leading-5 text-slate-600">画面で色を試せます。明るい色は文字やボタンが読みやすい濃さに調整します。</p>
      {error && <p role="alert">保存できませんでした。もう一度お試しください。</p>}
      <div className="flex items-center justify-between gap-2">
        <button className="min-h-11 text-sm text-slate-600 underline" onClick={() => setDraft(defaultInk)}>初期色に戻す</button>
        <button className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white" onClick={() => {
          if (saved===color) return close();
          saveInk(color,ok => ok ? close() : fail(true));
        }}>この色で保存</button>
      </div>
    </dialog>
  </>;
}
