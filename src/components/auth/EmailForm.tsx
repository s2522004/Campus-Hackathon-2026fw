"use client";

import { useState, type FormEvent } from "react";
import { videoDemo } from "@/lib/supabase/config";
import { getSupabaseClient } from "@/lib/supabase/client";

export function EmailForm({ busy, setBusy }: { busy: boolean; setBusy: (busy: boolean) => void }) {
  const [signup, setSignup] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    const values = new FormData(form);
    const credentials = {
      email: String(values.get("email")).trim(),
      password: String(values.get("password")),
    };
    if (videoDemo) {
      if (credentials.email !== videoDemo.email || credentials.password !== videoDemo.password) {
        setMessage("メールアドレスまたはパスワードが違います。");
        return;
      }
      document.cookie = "ge-video=1; Path=/; SameSite=Strict";
      location.replace("/");
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;
    if (signup && credentials.password !== values.get("confirmation")) {
      setMessage("パスワードが一致しません。もう一度入力してください。");
      form.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = signup
        ? await client.auth.signUp({
            ...credentials, options: { emailRedirectTo: location.origin + "/auth/callback" },
          })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) {
        setMessage(result.error.status === 429
          ? "試行回数の上限に達しました。時間をおいて再度お試しください。"
          : signup ? "登録できませんでした。入力内容とメール認証の設定を確認してください。"
            : "ログインできませんでした。入力内容と確認メールをご確認ください。");
      } else if (result.data.session) {
        location.replace("/");
      } else if (signup) {
        setMessage("確認メールが届いたら、このブラウザでリンクを開いてください。登録済みの方はログインしてください。");
        form.reset();
        setSignup(false);
      }
    } catch {
      setMessage("通信できませんでした。接続を確認して再度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="mt-6 space-y-4 border-t pt-5 text-left text-sm">
      <p className="font-semibold text-indigo-700">メールアドレスで{signup ? "新規登録" : "ログイン"}</p>
      <label className="block">メールアドレス
        <input className="mt-1 w-full rounded-xl border p-3 text-base" type="email" name="email"
          defaultValue={videoDemo?.email} required autoComplete={videoDemo ? "off" : "email"} disabled={busy} />
      </label>
      <label className="block">パスワード{signup && "（8文字以上）"}
        <input className="mt-1 w-full rounded-xl border p-3 text-base" key={signup ? "signup" : "login"} type="password" name="password"
          defaultValue={videoDemo?.password} required minLength={signup ? 8 : undefined} autoComplete={videoDemo ? "off" : signup ? "new-password" : "current-password"}
          disabled={busy} />
      </label>
      {signup && <>
        <label className="block">パスワード（確認）
          <input className="mt-1 w-full rounded-xl border p-3 text-base" type="password" name="confirmation"
            required autoComplete="new-password" disabled={busy} />
        </label>
        <p className="text-xs leading-5 text-slate-600">登録後、確認メールのリンクをこのブラウザで開いてください。</p>
      </>}
      <button className="w-full rounded-xl bg-indigo-700 py-3 font-semibold text-white disabled:opacity-60" disabled={busy}>
        {busy ? "送信中…" : signup ? "確認メールを送信" : "メールでログイン"}
      </button>
      {!videoDemo && <button type="button" className="text-indigo-700 underline" disabled={busy}
        onClick={() => { setSignup(!signup); setMessage(""); }}>
        {signup ? "ログインに戻る" : "初めての方はこちら（新規登録）"}
      </button>}
      <p role="status" className="text-slate-700">{message}</p>
    </form>
  );
}
