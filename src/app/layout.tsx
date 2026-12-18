import type { Metadata } from "next";
import "./globals.css";
import { AccountGate } from "@/lib/storage/AccountGate";
import { AppHeader } from "@/components/layout/AppHeader";
import { EvolutionCelebrationHost } from "@/components/avatar/EvolutionCelebrationHost";
import { CelebrationSoundHost } from "@/components/avatar/CelebrationSoundHost";
import { RoomGiftHost } from "@/components/room/RoomGiftHost";

export const metadata: Metadata = {
  title: "Goal Evolution | AI目標達成＆アバター成長アプリ",
  description:
    "AIと一緒に目標を小さなタスクに分解し、日々の達成でアバターを進化させる目標達成支援アプリ。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="min-h-screen antialiased">
        <AccountGate>
          <AppHeader />
          <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
            {children}
          </main>
          {/* 進化演出と効果音は GoalProvider（AccountGate の中）が必要 */}
          <EvolutionCelebrationHost />
          <CelebrationSoundHost />
          <RoomGiftHost />
        </AccountGate>
        <AccountGate>{children}</AccountGate>
      </body>
    </html>
  );
}
