"use client";

import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";

export function LogoutButton({ disabled = false }: { disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className="rounded-lg px-2 py-2 text-sm font-semibold underline disabled:opacity-50"
        disabled={busy || disabled} onClick={async () => {
          setBusy(true);
          try {
            const client = getSupabaseClient();
            if (!client || (await client.auth.signOut({ scope: "local" })).error) throw new Error();
            location.replace("/login");
          } catch {
            setFailed(true);
            setBusy(false);
          }
        }}>{busy ? "ログアウト中…" : "ログアウト"}</button>
      {failed && <span role="alert">ログアウトに失敗しました。再度お試しください。</span>}
    </span>
  );
}
