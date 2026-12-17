"use client";

import React from "react";
import Link from "next/link";
import { Wand2 } from "lucide-react";
import { isAvatarImageOutdated } from "@/domain/avatar/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";

/**
 * アバター画像がまだない・古い作り方のままのときに、作成・作り直しをすすめる。
 * 画像は最初に1回だけ作って保存する方式なので、作り方を変えても自動では作り直さない（無料枠を節約するため）。
 */
export function AvatarRefreshNotice({ className = "" }: { className?: string }) {
  const { images } = useAvatarStudio();
  const list = Object.values(images);
  const hasImages = list.length > 0;
  const outdated = list.some(isAvatarImageOutdated);
  if (hasImages && !outdated) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 ${className}`}
    >
      <p>
        {hasImages
          ? "アバターの作り方が新しくなりました。作り直すと、顔写真からもっと本人らしいアバターになります。"
          : "顔写真から、あなただけのアバターを作りましょう。"}
      </p>
      <Link
        href="/avatar/ideal"
        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
      >
        <Wand2 className="h-3.5 w-3.5" />
        {hasImages ? "作り直す" : "アバターを作る"}
      </Link>
    </div>
  );
}
