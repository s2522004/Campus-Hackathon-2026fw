"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, PlusCircle, Sparkles, Home, UserRound, Volume2, VolumeX } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { setSoundEnabled, useSoundEnabled } from "@/lib/sound/sfx";

export function AppHeader() {
  const pathname = usePathname();
  const { progress, isHydrated } = useGoalStore();
  const soundEnabled = useSoundEnabled();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="max-[449px]:hidden">
            <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              Goal Evolution
            </span>
            <span className="ml-2 hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:inline-block">
              MVP
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-3">
          {isHydrated && (
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 lg:flex">
              <span className="text-indigo-600">Lv.{progress.level}</span>
              <span className="text-slate-300">|</span>
              <span>{progress.currentStage.name}</span>
            </div>
          )}

          <Link
            href="/" aria-label="ホーム"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition sm:px-3 ${
              pathname === "/"
                ? "bg-slate-100 text-slate-900"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Home className="h-4 w-4" />
            <span className="hidden sm:inline">ホーム</span>
          </Link>

          <Link href="/records" aria-label="成長記録" title="成長記録"
            aria-current={pathname === "/records" ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium sm:px-3 ${
              pathname === "/records" ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"
            }`}>
            <ChartColumn className="h-4 w-4" />
            <span className="hidden sm:inline">成長記録</span>
          </Link>

          <Link
            href="/avatar" aria-label="アバター"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition sm:px-3 ${
              pathname.startsWith("/avatar")
                ? "bg-slate-100 text-slate-900"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <UserRound className="h-4 w-4" />
            <span className="hidden sm:inline">アバター</span>
          </Link>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? "効果音をオフにする" : "効果音をオンにする"}
            title={soundEnabled ? "効果音：オン" : "効果音：オフ"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <Link
            href="/goals/new"
            aria-label="目標を作る"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 sm:gap-1.5 sm:px-3.5"
          >
            <PlusCircle className="h-4 w-4" />
            <span className="sm:hidden">目標</span>
            <span className="hidden sm:inline">目標を作る</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
