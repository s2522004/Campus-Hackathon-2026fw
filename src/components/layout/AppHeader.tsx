"use client";

import { ThemePicker } from "@/components/journal/ThemePicker";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, CircleCheck, Home, PlusCircle, NotebookPen, Target, UserRound, Volume2, VolumeX } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { setSoundEnabled, useSoundEnabled } from "@/lib/sound/sfx";

const destinations = [
  { href: "/", label: "ホーム", icon: Home },
  { href: "/goals", label: "目標", icon: Target },
  { href: "/habits", label: "習慣", icon: CircleCheck },
  { href: "/avatar", label: "アバター", icon: UserRound },
  { href: "/records", label: "成長記録", icon: ChartColumn },
];

export function AppHeader() {
  const pathname = usePathname();
  const { progress, isHydrated } = useGoalStore();
  const soundEnabled = useSoundEnabled();

  return <>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-xl focus:bg-white focus:p-3">本文へ移動</a>
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="mx-auto flex min-h-14 max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6 lg:min-h-16">
        <Link href="/" aria-label="Goal Evolution ホーム" className="flex min-h-11 min-w-0 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <NotebookPen className="size-5" />
          </span>
          <span className="journal-title text-base font-bold tracking-tight max-[375px]:hidden sm:text-lg">Goal Evolution</span>
        </Link>
        <nav aria-label="メイン" className="fixed inset-x-0 bottom-0 grid grid-cols-5 border-t border-slate-200 bg-white px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] lg:static lg:flex lg:gap-1 lg:border-0 lg:p-0">
          {destinations.map(({href,label,icon:Icon}) => {
            const active = pathname === href || (href !== "/" && pathname.startsWith(href + "/")) ||
              (href === "/avatar" && pathname === "/shop");
            return <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-center text-xs font-semibold text-slate-600 hover:bg-slate-50 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-700 lg:min-h-11 lg:flex-row lg:gap-1.5 lg:px-3 lg:text-sm">
              <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={active ? 2.5 : 1.8} />
              {label}
            </Link>;
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          {isHydrated && <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-indigo-700 sm:inline lg:hidden xl:inline">
            Lv.{progress.level} · {progress.currentStage.name}
          </span>}
          <ThemePicker />
          <button type="button" onClick={() => setSoundEnabled(!soundEnabled)} aria-pressed={soundEnabled}
            aria-label={soundEnabled ? "効果音をオフにする" : "効果音をオンにする"}
            title={soundEnabled ? "効果音：オン" : "効果音：オフ"}
            className="inline-flex size-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-50">
            {soundEnabled ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </button>
          <Link href="/goals/new" aria-label="目標を作る"
            className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700">
            <PlusCircle className="size-4 shrink-0" />
            <span className="hidden min-[460px]:inline">目標を作る</span>
          </Link>
        </div>
      </div>
    </header>
  </>;
}
