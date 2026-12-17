import type { Metadata } from "next";
import "./globals.css";
import { AccountGate } from "@/lib/storage/AccountGate";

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
        <AccountGate>{children}</AccountGate>
      </body>
    </html>
  );
}
