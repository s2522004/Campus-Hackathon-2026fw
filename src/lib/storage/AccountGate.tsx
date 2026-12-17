"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseClient, localDemo, isSupabaseConfigured } from "@/lib/supabase/client";
import { loadAccount, saveAccount } from "@/lib/supabase/account";
import type { AppDataSnapshot } from "@/domain/types";
import { GoalProvider } from "./GoalContext";

function Account({ id, children }: { id: string; children: ReactNode }) {
  const [initial, setInitial] = useState<AppDataSnapshot>();
  const revision = useRef(0);
  const [status, setStatus] = useState<"ready" | "saving" | "failed" | "conflict">("ready");
  const [message, setMessage] = useState("");
  const pending = useRef<AppDataSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    loadAccount(id).then(result => {
      if (!active) return;
      revision.current = result.revision;
      setInitial(result.snapshot);
    }).catch(() => {
      if (active) setMessage("データを読み込めませんでした。再読み込みしてください。");
    });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (pending.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  async function save(next: AppDataSnapshot) {
    pending.current = next;
    setStatus("saving");
    try {
      revision.current = await saveAccount(next, revision.current);
      pending.current = null;
      setStatus("ready");
    } catch (error) {
      setStatus(error instanceof Error && error.message === "conflict" ? "conflict" : "failed");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-3 bg-indigo-50 px-4 py-2 text-sm text-indigo-950" role="status">
        {message}
        {!initial && !message && "データを読み込み中…"}
        {status === "saving" && "保存中…"}
        {status === "failed" && <>
          変更を保存できませんでした。
          <button className="underline" onClick={() => save(pending.current!)}>再試行</button>
        </>}
        {status === "conflict" && "別の更新が保存されています。再読み込みすると未保存の変更は失われます。"}
        {(status === "conflict" || (!initial && message)) &&
          <button className="underline" onClick={() => location.reload()}>再読み込み</button>}
        <button disabled={status !== "ready"} onClick={async () => {
          const { error } = await getSupabaseClient()!.auth.signOut({ scope: "local" });
          if (error) setMessage("ログアウトに失敗しました。");
          else location.replace("/");
        }}>ログアウト</button>
      </div>
      {initial && <div inert={status !== "ready"}>
        <GoalProvider initial={initial} onSave={save}>{children}</GoalProvider>
      </div>}
    </>
  );
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const params = new URLSearchParams(location.search);
    if (params.has("error") || location.hash.includes("error=")) setError(true);
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (session && session.user.app_metadata.provider !== "google") setError(true);
      setId(session?.user.app_metadata.provider === "google" ? session.user.id : null);
      if (event === "INITIAL_SESSION" && params.has("code") && !session) setError(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (localDemo) return <GoalProvider>{children}</GoalProvider>;
  if (id) return <Account key={id} id={id}>{children}</Account>;
  const configured = isSupabaseConfigured();
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-indigo-50 to-violet-100 px-5">
      <section className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-lg">
        <h1 className="text-3xl font-bold text-indigo-700">Goal Evolution</h1>
        <p className="my-5 text-slate-600">毎日の小さな達成で、アバターと一緒に成長しよう。</p>
        {!configured ? "ログインの設定が完了していません。" : id === undefined ? "ログイン状態を確認中…" :
          <button className="w-full rounded-xl border border-slate-300 py-3 font-semibold hover:bg-slate-50"
            onClick={async () => {
              setError(false);
              try {
                const result = await getSupabaseClient()!.auth.signInWithOAuth({
                  provider: "google", options: { redirectTo: location.origin + "/" },
                });
                if (result.error) setError(true);
              } catch { setError(true); }
            }}>Googleでログイン</button>}
        {error && <p role="alert" className="mt-4 text-sm text-rose-700">ログインできませんでした。もう一度お試しください。</p>}
      </section>
    </main>
  );
}
