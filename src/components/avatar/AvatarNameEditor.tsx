"use client";

import React, { useState } from "react";
import { frameStyle } from "@/domain/shop";
import { Check, Pencil, X } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";

/** 名前の最大文字数（AvatarCustomizerModal と合わせる） */
const MAX_LENGTH = 24;

/**
 * アバターの名前。鉛筆ボタンでその場で書き換えられる。
 * 名前は profile.displayName に保存する（ヘッダーの表示も同じ名前になる）。
 *  - Enter または ✓ で保存、Esc または × で取り消し
 *  - 空のまま保存したときは元の名前に戻す
 */
export function AvatarNameEditor({ className = "" }: { className?: string }) {
  const { snapshot, updateAvatarAndProfile } = useGoalStore();
  const name = snapshot.profile.displayName;
  const [draft, setDraft] = useState<string | null>(null);

  const save = () => {
    const trimmed = (draft ?? "").trim();
    if (trimmed && trimmed !== name) updateAvatarAndProfile({ displayName: trimmed });
    setDraft(null);
  };

  if (draft === null) {
    return (
      <div className={`group flex items-center gap-1 ${className}`}>
        <h1 className={`text-lg font-bold ${frameStyle(snapshot.shopState?.equipped)}`}>{name}</h1>
        <button
          type="button"
          onClick={() => setDraft(name)}
          aria-label="アバターの名前を変える"
          title="名前を変える"
          className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <form
      className={`flex items-center gap-1 ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        autoFocus
        value={draft}
        maxLength={MAX_LENGTH}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
        aria-label="アバターの名前"
        placeholder="名前を入力"
        className="w-40 rounded-lg border border-indigo-300 bg-white px-2 py-0.5 text-base font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-200 sm:w-48"
      />
      <button
        type="submit"
        aria-label="名前を保存"
        className="rounded-md p-1 text-indigo-600 hover:bg-indigo-50"
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => setDraft(null)}
        aria-label="名前の変更をやめる"
        className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
      >
        <X className="h-4 w-4" />
      </button>
    </form>
  );
}
