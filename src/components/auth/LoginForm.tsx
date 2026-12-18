"use client";

import { useEffect, useState } from "react";
import { Sparkles, LoaderCircle } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { config, videoDemo } from "@/lib/supabase/config";
import { EmailForm } from "./EmailForm";
import { LogoutButton } from "./LogoutButton";

export function LoginForm({ message, retry }: { message: string; retry: boolean }) {
  const [busy, setBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [error, setError] = useState(message);
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function signIn() {
    setBusy(true);
    setError("");
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error();
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google", options: { redirectTo: window.location.origin + "/auth/callback" },
      });
      if (error || !data.url) throw new Error();
    } catch {
      setError("Googleに接続できませんでした。時間をおいて再度お試しください。");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-gradient-to-br from-indigo-50 via-white to-violet-100 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-indigo-100 bg-white p-6 text-center shadow-xl shadow-indigo-100/60 sm:p-10">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
          <Sparkles aria-hidden />
        </div>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-indigo-950">Goal Evolution</h1>
        <p className="mb-8 mt-3 text-sm leading-6 text-slate-600">毎日の小さな達成が，あなたの未来を変える．</p>
        {videoDemo ? (
          <EmailForm busy={emailBusy} setBusy={setEmailBusy} />
        ) : <>
        <button onClick={signIn} disabled={!config || busy || emailBusy} aria-busy={busy}
          className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-3 font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-60">
          {busy && <LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden />}
          {busy ? "Googleに接続中…" : "Googleでログイン"}
        </button>
        {(!config || error) && <p role="alert" className="mt-4 text-sm text-rose-700">
          {config ? error : "ログインの設定が完了していません。"}
        </p>}
        {retry && <div className="mt-3 flex items-center justify-center gap-4 text-sm text-indigo-700">
          <button className="underline" onClick={() => location.replace("/")}>再試行</button><LogoutButton />
        </div>}
        {config && !busy && <EmailForm busy={emailBusy} setBusy={setEmailBusy} />}
        </>}
      </section>
    </main>
  );
}
