"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { localDemo } from "@/lib/supabase/client";
import { captureDetails, type AlbumPhoto } from "@/domain/avatar/album";
import { previousGoal } from "@/domain/goals/continuation";
import { partnerView } from "@/domain/avatar/partner";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";
import { getUsableBodyImage } from "@/lib/avatar/useBodyImageGeneration";
import { loadPhotos, rasterize, removePhoto, savePhoto } from "@/lib/storage/album";

const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50";
const secondary = "rounded-xl border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-40";
type Gallery = Awaited<ReturnType<typeof loadPhotos>>;

function Photo({photo}: {photo:AlbumPhoto}) {
  const partner = partnerView(photo.partner);
  return <div className="min-w-0 space-y-2 break-words text-sm">
    <div className="relative flex h-56 items-center justify-center overflow-hidden rounded-2xl"
      style={{background:`linear-gradient(${photo.room.wall} 76%,${photo.room.floor} 76%)`}}>
      <Image unoptimized width={220} height={220} className="h-full w-full object-contain p-3"
        src={photo.image} alt={photo.stage.name + "のアバター（" + photo.kind + "）"} />
      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-indigo-900">Lv.{photo.level}</span>
    </div>
    <p className="font-semibold">{photo.goal ? "🏆 " + photo.goal.title : "成長の記録"}</p>
    <p>Stage {photo.stage.stageNumber} · {photo.stage.name}　{photo.totalExp.toLocaleString("ja-JP")} EXP</p>
    <time dateTime={photo.capturedAt} className="block text-xs text-slate-600">{new Date(photo.capturedAt).toLocaleString("ja-JP")} · {photo.kind}</time>
    {photo.comment && <p className="whitespace-pre-wrap rounded-xl bg-indigo-50 p-3">{photo.comment}</p>}
    <details className="text-xs leading-6 text-slate-600">
      <summary className="cursor-pointer font-semibold">撮影時の状態</summary>
      <p>パートナー　{partner ? partner.icon + " " + partner.name + " · " + partner.voice.label : "未設定"}</p>
      <p>総合コンディション　{photo.conditions?.overall ?? "未記録"}</p>
      <p>装備ID　{photo.equipment.join("、") || "なし"}</p>
      <p>解放済み家具　{photo.room.furniture.join("、") || "なし"}</p>
    </details>
  </div>;
}

export default function Album({initialGoal}: {initialGoal:string}) {
  const { snapshot, progress, isHydrated } = useGoalStore();
  const studio = useAvatarStudio();
  const owner = snapshot.profile.id;
  const [goalId, choose] = useState(initialGoal);
  const [draft, preview] = useState<AlbumPhoto>();
  const [gallery, setGallery] = useState<Gallery>();
  const [page, navigate] = useState(0);
  const [revision, refresh] = useState(0);
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const [message, show] = useState("");
  const [retry, lock] = useState(false);

  useEffect(() => {
    if (!isHydrated || localDemo) return;
    let active = true;
    fail(false);
    setGallery(undefined);
    loadPhotos(owner,page).then(result => {
      if (!active) return;
      if (page && !result.photos.length) navigate(page-1);
      else setGallery(result);
    }).catch(() => { if (active) fail(true); });
    return () => { active = false; };
  }, [owner, page, revision, isHydrated]);

  if (!isHydrated) return <p>読み込み中…</p>;
  if (localDemo) return <p>非公開アルバムはログイン版で利用できます。</p>;
  const stage = progress.currentStage;
  const goals = snapshot.goals.filter(g => previousGoal(snapshot,g.id));
  const invalidGoal = !!goalId && !previousGoal(snapshot,goalId);

  async function capture() {
    wait(true);
    show("");
    try {
      const body = getUsableBodyImage(studio,stage.id);
      const portrait = studio.images[stage.id];
      const generated = body ?? portrait;
      const url = generated?.dataUrl ?? createAvatarPlaceholderDataUrl(snapshot.profile.avatarConfig,stage);
      if (url === studio.referencePhoto) throw new Error("REFERENCE_PHOTO");
      const image = await rasterize(url);
      preview({ version:1, id:crypto.randomUUID(), capturedAt:new Date().toISOString(), image,
        kind:body ? "全身" : portrait ? "顔" : "標準イラスト", comment:draft?.comment ?? "",
        ...captureDetails(snapshot,stage,progress.level,goalId) });
      lock(false);
    } catch { show("撮影できませんでした。アバター画像と対象の目標を確認してください。"); }
    finally { wait(false); }
  }

  async function save() {
    if (!draft || busy) return;
    wait(true);
    try {
      await savePhoto(owner,draft);
      preview(undefined);
      lock(false);
      navigate(0);
      refresh(n => n+1);
      show("アルバムに保存しました。");
    } catch {
      lock(true);
      show("保存を確認できませんでした。接続とストレージ設定を確認し、同じ写真で再試行できます。達成記録は変わりません。");
    } finally { wait(false); }
  }

  async function remove(id:string) {
    if (!confirm("この記念写真とコメントを削除しますか？ 元に戻せません。目標や報酬は残ります。")) return;
    wait(true);
    try {
      await removePhoto(owner,id);
      refresh(n => n+1);
      show("記念写真を削除しました。");
    } catch { show("削除を確認できませんでした。一覧を再読み込みしてください。"); }
    finally { wait(false); }
  }

  return <div className="mx-auto max-w-3xl space-y-5 text-slate-800">
    <Link href="/records" className="text-sm text-indigo-700">← 成長記録へ</Link>
    <h1 className="text-2xl font-bold">進化アルバム</h1>
    <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-3xl border bg-white p-5 shadow-sm">
      <h2 className="font-bold">{draft ? "保存前のプレビュー" : "今の姿を記念に残す"}</h2>
      {!draft ? <>
        <label className="block text-sm font-semibold">達成した目標（任意）
          <select className="mt-2 block w-full rounded-xl border p-3" value={goalId} onChange={e => choose(e.target.value)}>
            <option value="">目標を指定しない</option>
            {invalidGoal && <option value={goalId} disabled>目標を選び直してください</option>}
            {goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </label>
        <p className="text-sm text-slate-600">この端末の現在の全身画像、顔画像、標準イラストの順で使います。過去の目標を選んだ場合も、撮影時点の姿と成長記録が残ります。</p>
        <button className={primary} onClick={capture} disabled={invalidGoal}><Camera size={17}/> 撮影して確認</button>
      </> : <>
        <Photo photo={{...draft,comment:""}}/>
        <label className="block text-sm">ひとこと（任意・200文字まで）
          <textarea disabled={retry} className="mt-2 block w-full rounded-xl border p-3" rows={2} maxLength={200}
            value={draft.comment} onChange={e => preview({...draft,comment:e.target.value})} />
        </label>
        <div className="flex flex-wrap gap-3">
          <button className={primary} onClick={save}>{retry ? "保存を再試行" : "非公開で保存"}</button>
          <button className={secondary} onClick={capture}>撮り直す</button>
          <button className={secondary} onClick={() => { preview(undefined); show(""); lock(false); }}>キャンセル</button>
        </div>
      </>}
      <p className="text-xs leading-relaxed text-slate-600">保存すると、画像・日時・成長状態・装備・家具・パートナー設定・選んだ目標名とID・コメントが本人専用のSupabaseに保存されます。元の顔写真は送りません。</p>
    </fieldset>
    <p role="status" className="text-sm text-indigo-800">{busy ? "処理中…" : message}</p>
    <div className="flex items-center justify-between">
      <h2 className="font-bold">保存した写真</h2>
      <button className={secondary} disabled={busy} onClick={() => refresh(n => n+1)}>再読み込み</button>
    </div>
    {failed ? <p role="alert">アルバムを読み込めませんでした。通信とストレージ設定をご確認ください。</p>
      : !gallery ? <p>読み込み中…</p> : !gallery.photos.length ? <p>まだ写真はありません。</p> :
        <div className="grid gap-4 sm:grid-cols-2">
          {gallery.photos.map(({id,photo}) => <article key={id} className="min-w-0 space-y-3 rounded-3xl border bg-white p-4 shadow-sm">
            {photo ? <Photo photo={photo}/> : <p>写真を読み込めませんでした。再読み込みをお試しください。</p>}
            {photo && <button className="flex items-center gap-1 text-sm text-rose-700" disabled={busy} onClick={() => remove(id)}>
              <Trash2 size={15}/>この写真を削除</button>}
          </article>)}
        </div>}
    {(page > 0 || gallery?.more) && <div className="flex justify-between">
      <button className={secondary} disabled={busy || !page} onClick={() => navigate(page-1)}>新しい写真</button>
      <button className={secondary} disabled={busy || !gallery?.more} onClick={() => navigate(page+1)}>以前の写真</button>
    </div>}
  </div>;
}
