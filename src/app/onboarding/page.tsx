"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { LogoutButton } from "@/components/auth/LogoutButton";

export default function Onboarding() {
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function read() {
      const client = getSupabaseClient();
      if (!client) throw new Error();
      const { data, error } = await client.from("profiles").select("display_name").single();
      if (error) throw error;
      if (active) {
        setName(data.display_name);
        setReady(true);
      }
    }
    read().catch(() => { if (active) setError("プロフィールを取得できませんでした。再読み込みしてください。"); });
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || saving || !name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error();
      const { error } = await client.rpc("complete_onboarding", { p_display_name: name.trim() });
      if (error) throw error;
      location.replace("/");
    } catch {
      setError("設定を保存できませんでした。再度お試しください。");
      setSaving(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-indigo-50 px-4 py-8">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-3xl bg-white p-6 shadow-sm sm:p-9">
        <h1 className="text-2xl font-bold text-indigo-950">最初の設定</h1>
        <p className="text-sm leading-6 text-slate-600">今は表示名を設定すると始められます。アバターとAIパートナーの初期設定は今後追加予定です。</p>
        <label className="block font-semibold">表示名
          <input className="mt-2 min-h-12 w-full rounded-xl border px-3 font-normal"
            required maxLength={80} autoComplete="nickname" disabled={!ready || saving}
            value={name} onChange={e => setName(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button disabled={!ready || saving || !name.trim()}
          className="min-h-12 w-full rounded-xl bg-indigo-700 font-semibold text-white disabled:opacity-50">
          {saving ? "保存中…" : "表示名を保存して始める"}
        </button>
        <LogoutButton disabled={saving} />
      </form>
    </main>
  );
}
