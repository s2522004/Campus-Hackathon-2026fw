"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseClient, localDemo } from "@/lib/supabase/client";
import { loadAccount, saveAccount } from "@/lib/supabase/account";
import type { AppDataSnapshot, TaskRecordCommand } from "@/domain/types";
import { acceptsUser } from "@/lib/supabase/authPolicy";
import { AppHeader } from "@/components/layout/AppHeader";
import { EvolutionCelebrationHost } from "@/components/avatar/EvolutionCelebrationHost";
import { CelebrationSoundHost } from "@/components/avatar/CelebrationSoundHost";
import { RoomGiftHost } from "@/components/room/RoomGiftHost";
import { AvatarLinkBridge } from "@/components/avatar/AvatarLinkBridge";
import { usePathname, useSearchParams } from "next/navigation";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { setAvatarOwner } from "./avatarStore";
import type { ChangeShopItem } from "@/domain/shop";
import { GoalProvider } from "./GoalContext";

import { AvatarDemo } from "../mock/AvatarDemo";
import { createAvatarStream } from "@/domain/avatar/updates";
import { AvatarSubscription, useAvatarUpdates } from "./AvatarUpdates";

function AvatarDebug({ issue }: { issue: string }) {
  const params = useSearchParams();
  return params.get("avatarDebug") === "1" ? <AvatarEventPreview issue={issue} /> : null;
}

function AvatarEventPreview({ issue }: { issue: string }) {
  const [version, setVersion] = useState<number>();
  const [history, setHistory] = useState<string[]>([]);
  useAvatarUpdates(({ growth, events }) => {
    setVersion(growth.stateVersion);
    if (!events.length) return;
    const names = events.map(event => event.type).join(" · ");
    console.info("[avatar]", names);
    setHistory(previous => [`v${growth.stateVersion} ${names}`, ...previous].slice(0, 3));
  });
  return (
    <aside className="border-b bg-slate-50 px-4 py-2 text-xs text-slate-700">
      <strong>アバター連携（開発用）</strong>
      <span className="ml-2">{issue || (version === undefined ? "初回同期待ち" : `同期済み v${version}`)}</span>
      {history.length ? history.map(line => <p key={line}>{line}</p>) :
        <p>イベント待ち · タスクを完了または取り消してください</p>}
    </aside>
  );
}

function Account({ id, children }: { id: string; children: ReactNode }) {
  const [coins, setCoins] = useState<number>();
  const [initial, setInitial] = useState<AppDataSnapshot>();
  const [avatarIssue, setAvatarIssue] = useState("");
  const [stream, setStream] = useState<ReturnType<typeof createAvatarStream>>();
  const revision = useRef(0);
  const [status, setStatus] = useState<"ready" | "saving" | "failed" | "conflict">("ready");
  const [message, setMessage] = useState("");
  const saving = useRef(false);
  const retryRecord = useRef<(() => void) | null>(null);
  const pending = useRef<AppDataSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    loadAccount(id).then(result => {
      if (!active) return;
      revision.current = result.revision;
      setCoins(result.coins);
      setStream(createAvatarStream(id, result.revision, result.snapshot, result.coins));
      setInitial(result.snapshot);
    }).catch(() => {
      if (active) setMessage("データを読み込めませんでした。再読み込みしてください。");
    });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (pending.current || retryRecord.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const changeShopItem: ChangeShopItem = async ({ action, item }, current, commit) => {
    const client = getSupabaseClient();
    if (!client || saving.current || current.profile.id !== id) throw new Error("BUSY");
    saving.current = true;
    setStatus("saving");
    try {
      if (!revision.current) {
        const first = await saveAccount(current, 0);
        revision.current = first.revision;
        commit(first.snapshot);
        stream?.commit(first.revision, first.snapshot);
      }
      const { data, error } = await client.rpc(item.slot ? "change_shop_item" : "change_profile_frame", {
        actor_id: id, expected_revision: revision.current, intent: action, item: item.id, quoted_price: item.price,
      });
      if (error || data?.snapshot?.profile?.id !== id || data.shop?.userId !== id) {
        throw new Error(error?.message ?? "ACCOUNT_CHANGED");
      }
      if (data.revision > revision.current) {
        revision.current = data.revision;
        commit(data.snapshot);
        stream?.commit(data.revision, data.snapshot);
      }
      setCoins(data.shop.balance);
      return data.shop;
    } finally {
      saving.current = false;
      setStatus("ready");
    }
  };

  async function record(command: TaskRecordCommand, committed: (next: AppDataSnapshot) => void) {
    if (saving.current) return;
    saving.current = true;
    retryRecord.current = () => record(command, committed);
    setStatus("saving");
    try {
      const response = await fetch("/api/tasks/record", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...command, revision: revision.current }),
      });
      if (!response.ok) {
        setStatus(response.status < 500 ? "conflict" : "failed");
        return;
      }
      const result = await response.json();
      if (result.snapshot?.profile?.id !== id) throw new Error("ACCOUNT_CHANGED");
      revision.current = result.revision;
      if (Number.isSafeInteger(result.netCoin)) setCoins(result.netCoin);
      retryRecord.current = null;
      committed(result.snapshot);
      const issue = stream?.commit(result.revision, result.snapshot, command);
      if (process.env.NODE_ENV === "development") setAvatarIssue(issue ?? "");
      setStatus("ready");
    } catch {
      setStatus("failed");
    } finally {
      saving.current = false;
    }
  }

  const receiveSave = useRef<((saved: AppDataSnapshot) => void) | null>(null);
  async function save(next: AppDataSnapshot, committed?: (saved: AppDataSnapshot) => void) {
    if (committed) receiveSave.current = committed;
    pending.current = next;
    if (saving.current) return;
    saving.current = true;
    setStatus("saving");
    try {
      // A goal update may also record a new avatar stage before the first write returns.
      while (pending.current) {
        const current: AppDataSnapshot = pending.current;
        const result = await saveAccount(current, revision.current);
        revision.current = result.revision;
        const issue = stream?.commit(result.revision, result.snapshot);
        if (process.env.NODE_ENV === "development") setAvatarIssue(issue ?? "");
        if (pending.current === current) {
          pending.current = null;
          if (result.snapshot.streakState) setCoins(result.snapshot.streakState.netCoin);
          const notify = receiveSave.current;
          receiveSave.current = null;
          notify?.(result.snapshot);
        } else if (pending.current && result.snapshot.streakState) {
          // A queued edit must preserve bonus entries computed by the preceding write.
          const queued: AppDataSnapshot = pending.current;
          pending.current = { ...queued, expLogs: result.snapshot.expLogs,
            profile: { ...queued.profile, totalExp: result.snapshot.profile.totalExp } };
        }
      }
      setStatus("ready");
    } catch (error) {
      setStatus(error instanceof Error && error.message === "conflict" ? "conflict" : "failed");
    } finally {
      saving.current = false;
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-3 bg-indigo-50 px-4 py-2 text-sm text-indigo-950" role="status">
        {coins !== undefined && <span className="mr-auto font-semibold">{Math.max(0, coins)} Coin{coins < 0 && <span className="ml-2 text-amber-800">次回獲得分から {Math.abs(coins)} Coin 相殺予定</span>}</span>}
        {message}
        {!initial && !message && "データを読み込み中…"}
        {status === "saving" && "保存中…"}
        {status === "failed" && <>
          変更を保存できませんでした。
          <button className="underline" onClick={() => retryRecord.current ? retryRecord.current() : save(pending.current!)}>再試行</button>
        </>}
        {status === "conflict" && "記録を確定できませんでした。最新の予定とログイン状態を確認してください。再読み込みすると未保存の変更は失われます。"}
        {(status === "conflict" || (!initial && message)) &&
          <button className="underline" onClick={() => location.reload()}>再読み込み</button>}
        <LogoutButton disabled={status !== "ready"} />
      </div>
      {initial && <div inert={status !== "ready"}>
        <AvatarSubscription.Provider value={stream?.subscribe ?? null}>
          {process.env.NODE_ENV === "development" && (
            <Suspense fallback={null}><AvatarDebug issue={avatarIssue} /></Suspense>
          )}
          <GoalProvider initial={initial} onSave={save} onRecord={record} onShopItem={changeShopItem} saving={status !== "ready"}>{children}</GoalProvider>
        </AvatarSubscription.Provider>
      </div>}
    </>
  );
}

function SignedIn({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string>();
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (session && acceptsUser(session.user)) {
        setAvatarOwner(session.user.id);
        setId(session.user.id);
      } else {
        setId(undefined);
        location.replace(event === "SIGNED_OUT" ? "/login" : "/login?error=expired");
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return id ? <Account key={id} id={id}>{children}</Account> :
    <p role="status" className="p-6">ログイン状態を確認中…</p>;
}

export function AccountGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/login" || path === "/onboarding") return children;
  const shell = (
    <>
      <AppHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:pb-8">
        {children}
      </main>
      {/* 進化演出と効果音は GoalProvider（AccountGate の中）が必要 */}
      <EvolutionCelebrationHost />
      <CelebrationSoundHost />
      <RoomGiftHost />
      {/* アバター連携の受け取り口（1か所だけ） */}
      <AvatarLinkBridge />
    </>
  );
  if (localDemo && process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_AVATAR_DEMO === "1") {
    return <AvatarDemo><GoalProvider>{shell}</GoalProvider></AvatarDemo>;
  }
  return localDemo ? <GoalProvider>{shell}</GoalProvider> : <SignedIn>{shell}</SignedIn>;
}
