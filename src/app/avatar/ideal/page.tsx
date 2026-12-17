"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { IdealAvatarForm } from "@/components/avatar/IdealAvatarForm";

/** 理想の姿の設定画面 */
export default function IdealAvatarPage() {
  const router = useRouter();
  const { snapshot, isHydrated } = useGoalStore();

  if (!isHydrated) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">読み込み中...</div>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/avatar" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-3.5 w-3.5" />
        アバター画面へ戻る
      </Link>
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h1 className="text-xl font-bold text-slate-900">理想の姿を設定</h1>
        <p className="mb-6 mt-2 text-sm leading-relaxed text-slate-600">
          あなたの写真と「理想の自分」から、AI が4段階のアバターを作ります。目標を達成していくと、アバターが理想の姿へ進化します。
        </p>
        <IdealAvatarForm avatarConfig={snapshot.profile.avatarConfig} onCompleted={() => router.push("/avatar")} />
      </div>
    </div>
  );
}
