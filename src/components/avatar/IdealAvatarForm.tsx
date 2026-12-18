"use client";

/* eslint-disable @next/next/no-img-element -- data URL のプレビューを表示するため */
import React, { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarAppearance } from "@/domain/avatar/types";
import {
  AVATAR_GENDER_OPTIONS,
  AVATAR_GLASSES_OPTIONS,
  AVATAR_HAIR_COLORS,
  AVATAR_HAIR_LENGTHS,
  AVATAR_SKIN_TONES,
  DEFAULT_AVATAR_APPEARANCE,
  DEFAULT_AVATAR_IMAGE_STYLE,
  IDEAL_AVATAR_EXAMPLES,
  findStageById,
} from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { cropFace } from "@/lib/image/cropFace";
import { saveIdealSettings, savePhotoConsent, saveReferencePhoto, useAvatarStudio } from "@/lib/storage/avatarStore";
import { getGenerationKey, getResumableRun, useAvatarGeneration } from "@/lib/avatar/useAvatarGeneration";
import { PROVIDER_LABELS, useAvatarQuota } from "@/lib/avatar/useAvatarQuota";
import { CameraCapture } from "./CameraCapture";

const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

interface IdealAvatarFormProps {
  avatarConfig: AvatarConfig;
  /** 保存と画像生成が終わったとき */
  onCompleted?: () => void;
}

/**
 * 理想の姿の設定フォーム。
 * 本人写真（任意・カメラ撮影 or 画像選択）・見た目の調整・今の見た目・理想の姿を入力し、全進化段階の画像を生成する。
 * 絵柄と背景は全員共通（ツヤを抑えた3D）、服装は進化段階ごと、顔と髪は写真に合わせる。
 *
 * 写真は外部の画像生成AIに送るので、撮影・選択の前に同意を確認する（同意を取り消すと写真も消す）。
 * 途中で失敗したときは、同じ設定なら「○○から続きを作る」で、できた段階を作り直さずに続ける。
 */
export function IdealAvatarForm({ avatarConfig, onCompleted }: IdealAvatarFormProps) {
  const studio = useAvatarStudio();
  const [currentDescription, setCurrentDescription] = useState(studio.ideal?.currentDescription ?? "");
  const [idealDescription, setIdealDescription] = useState(studio.ideal?.idealDescription ?? "");
  const [appearance, setAppearance] = useState<AvatarAppearance>(studio.ideal?.appearance ?? DEFAULT_AVATAR_APPEARANCE);
  const [photo, setPhoto] = useState<string | null>(studio.referencePhoto);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  /** 顔を見つけて切り抜く（見つからなければ写真全体を使う） */
  async function applyPhoto(dataUrl: string) {
    setIsProcessingPhoto(true);
    setPhotoNotice(null);
    try {
      const face = await cropFace(dataUrl);
      if (!face) setPhotoNotice("顔を見つけられなかったので、写真全体を使います。正面から明るい場所で撮ると似やすくなります");
      setPhoto(await compressImageDataUrl(face ?? dataUrl, { maxSize: 640, quality: 0.88 }));
    } finally {
      setIsProcessingPhoto(false);
    }
  }
  const { generateAll, progress, error: generationError, isGenerating } = useAvatarGeneration();
  const { quota, refresh: refreshQuota } = useAvatarQuota();
  const consented = Boolean(studio.photoConsentAt);
  const providerLabel = quota ? PROVIDER_LABELS[quota.provider] : PROVIDER_LABELS.cloudflare;

  const style = studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE;
  // 前回の途中から続けられるか（同じ設定のときだけ）
  const generationKey = useMemo(
    () =>
      getGenerationKey({
        avatarConfig,
        ideal: { currentDescription: currentDescription.trim(), idealDescription: idealDescription.trim(), style, appearance },
        referencePhoto: photo,
      }),
    [avatarConfig, currentDescription, idealDescription, style, appearance, photo],
  );
  const resumable = getResumableRun(studio.generationRun, generationKey);
  const resumeStage = resumable ? findStageById(resumable.nextStageId) : null;
  const stagesToMake = 4 - (resumable?.doneCount ?? 0);

  function changeConsent(next: boolean) {
    savePhotoConsent(next ? new Date().toISOString() : null);
    // 同意を取り消したら、写真も消す（保存済みの写真も savePhotoConsent で消える）
    if (!next) {
      setPhoto(null);
      setPhotoNotice(null);
      setCameraOpen(false);
    }
  }

  function deletePhoto() {
    setPhoto(null);
    setPhotoNotice(null);
    // 保存済みの写真もすぐ消す（「保存してアバターを作る」を押すまで残らないように）
    saveReferencePhoto(null);
  }

  async function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setFormError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setFormError("画像ファイルを選択してください");
    if (file.size > PHOTO_MAX_BYTES) return setFormError("写真は 10MB 以下にしてください");
    try {
      // 先に縮小してから顔を探す（大きい写真でも速く処理できる）
      await applyPhoto(await compressImageDataUrl(file, { maxSize: 1280, quality: 0.9, format: "jpeg" }));
    } catch {
      setFormError("写真を読み込めませんでした");
    }
  }

  async function handleCameraCapture(dataUrl: string) {
    setCameraOpen(false);
    setFormError(null);
    try {
      await applyPhoto(dataUrl);
    } catch {
      setFormError("撮影した写真を読み込めませんでした");
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    if (photo && !consented) return setFormError("写真を使うには、写真の取り扱いへの同意が必要です");
    const ideal = {
      currentDescription: currentDescription.trim(),
      idealDescription: idealDescription.trim(),
      style,
      appearance,
    };
    try {
      saveIdealSettings(ideal);
      saveReferencePhoto(photo);
    } catch (err) {
      return setFormError(err instanceof Error ? err.message : "保存に失敗しました");
    }
    const ok = await generateAll({ avatarConfig, ideal, referencePhoto: photo });
    void refreshQuota();
    if (ok) onCompleted?.();
  }

  const generatingStage = progress?.currentStageId ? findStageById(progress.currentStageId) : null;
  const error = formError ?? generationError;

  return (
    <form
      onSubmit={handleSubmit}
      className="divide-y divide-slate-100 [&>*]:py-6 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0"
    >
      {/* 本人写真 */}
      <section className="space-y-3">
        <StepTitle step={1}>あなたの写真</StepTitle>
        <p className="text-sm leading-relaxed text-slate-600">
          顔写真をもとに、あなたに似たアバターを作ります。顔の部分は自動で切り抜きます。
        </p>
        <div className="flex items-center gap-4">
          <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 text-sm text-slate-400">
            {isProcessingPhoto ? (
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            ) : photo ? (
              <img src={photo} alt="写真のプレビュー" className="h-full w-full object-cover" />
            ) : (
              "未設定"
            )}
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              disabled={cameraOpen || !consented}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              カメラで撮影
            </button>
            <label
              className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 ${
                consented ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-50"
              }`}
            >
              <ImagePlus className="h-4 w-4" />
              写真を選ぶ
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={handlePhotoChange}
                disabled={!consented}
              />
            </label>
            {photo && (
              <button
                type="button"
                onClick={deletePhoto}
                className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                写真を削除
              </button>
            )}
          </div>
        </div>
        {photoNotice && <p className="text-sm text-amber-700">{photoNotice}</p>}
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            写真の取り扱い
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>写真はこの端末（ブラウザ）にだけ保存されます。</li>
            {providerLabel ? (
              <li>
                アバターの画像を作るときだけ、<strong className="text-slate-800">外部の画像生成AIサービス「{providerLabel}」</strong>
                に送られます。
              </li>
            ) : (
              <li>今はデモ画像の設定なので、写真は外部に送られません。</li>
            )}
            <li>顔の切り抜きは、この端末の中で行います。</li>
            <li>写真はいつでも削除できます。同意を取り消すと、保存した写真も削除されます。</li>
          </ul>
          <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => changeConsent(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            上の内容に同意して、写真を使う
          </label>
          {!consented && !photo && <p className="text-slate-500">同意すると、撮影・写真の選択ができます。写真なしでも作れます。</p>}
          {!consented && photo && (
            <p className="font-semibold text-amber-700">
              保存されている写真を使うには、同意が必要です。使わない場合は「写真を削除」を押してください。
            </p>
          )}
        </div>
        {cameraOpen && <CameraCapture onCapture={handleCameraCapture} onClose={() => setCameraOpen(false)} />}
      </section>

      {/* 見た目の調整（既定はすべて写真に合わせる） */}
      <fieldset id="appearance" className="scroll-mt-24 space-y-3">
        <legend className="sr-only">見た目の調整</legend>
        <StepTitle step={2}>見た目の調整</StepTitle>
        <p className="text-sm leading-relaxed text-slate-600">
          ふだんは写真に合わせて決まります。変えたいところだけ選んでください。
        </p>
        <SwatchPicker
          label="肌の色"
          value={appearance.skinTone}
          options={AVATAR_SKIN_TONES}
          onChange={(skinTone) => setAppearance((a) => ({ ...a, skinTone }))}
        />
        <SwatchPicker
          label="髪の色"
          value={appearance.hairColor}
          options={AVATAR_HAIR_COLORS}
          onChange={(hairColor) => setAppearance((a) => ({ ...a, hairColor }))}
        />
        <div className="flex items-start gap-2">
          <span className="w-16 shrink-0 pt-1 text-sm font-semibold text-slate-700">髪の長さ</span>
          <div className="flex flex-1 flex-wrap gap-2">
          {AVATAR_HAIR_LENGTHS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setAppearance((a) => ({ ...a, hairLength: o.value }))}
              aria-pressed={(appearance.hairLength ?? "photo") === o.value}
              className={`rounded-full border px-3 py-1 text-sm ${
                (appearance.hairLength ?? "photo") === o.value
                  ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {o.label}
            </button>
          ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-sm font-semibold text-slate-700">メガネ</span>
          {AVATAR_GLASSES_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setAppearance((a) => ({ ...a, glasses: o.value }))}
              aria-pressed={appearance.glasses === o.value}
              className={`rounded-full border px-3 py-1 text-sm ${
                appearance.glasses === o.value
                  ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-sm font-semibold text-slate-700">性別</span>
          {AVATAR_GENDER_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setAppearance((a) => ({ ...a, gender: o.value }))}
              aria-pressed={(appearance.gender ?? "photo") === o.value}
              className={`rounded-full border px-3 py-1 text-sm ${
                (appearance.gender ?? "photo") === o.value
                  ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          性別は、絵柄のせいで写真と違う見た目に描かれてしまうときに選んでください。
        </p>
      </fieldset>

      {/* 今の見た目 */}
      <section className="space-y-3">
        <StepTitle step={3} htmlFor="currentDescription">
          今のあなたの見た目
        </StepTitle>
        <p className="text-sm leading-relaxed text-slate-600">
          写真で伝わりにくい特徴があれば書いてください。なければ空欄で大丈夫です。
        </p>
        <textarea
          id="currentDescription"
          value={currentDescription}
          onChange={(e) => setCurrentDescription(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="例：たれ目、太めの眉、前髪は右分け"
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
        />
      </section>

      {/* 理想の姿 */}
      <section className="space-y-3">
        <StepTitle step={4} htmlFor="idealDescription" required>
          理想の自分
        </StepTitle>
        <p className="text-sm leading-relaxed text-slate-600">
          目標を達成したとき、どんな姿になっていたいかを書いてください。最後の段階のアバターになります。
        </p>
        <textarea
          id="idealDescription"
          value={idealDescription}
          onChange={(e) => setIdealDescription(e.target.value)}
          rows={4}
          maxLength={1000}
          required
          placeholder="例：引き締まった体型で、自信のある笑顔。おしゃれな服を着こなしている"
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base focus:border-indigo-500 focus:outline-none sm:text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {IDEAL_AVATAR_EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => setIdealDescription((v) => (v ? `${v}\n${ex.text}` : ex.text))}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50"
            >
              ＋ {ex.label}の例
            </button>
          ))}
        </div>
      </section>

      <div className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {!isGenerating && resumable && resumeStage && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {resumable.failed
              ? `前回は「${resumeStage.name}」の画像を作るところで失敗しました。`
              : `前回は「${resumeStage.name}」の画像を作る前に中断しました。`}
            {resumable.doneCount > 0 && `できている${resumable.doneCount}段階は作り直さずに、`}
            「{resumeStage.name}」から続きを作ります。
          </p>
        )}

        <button
          type="submit"
          disabled={isGenerating || isProcessingPhoto || !idealDescription.trim() || (!!photo && !consented)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />「{generatingStage?.name}」を生成中…（
              {(progress?.done ?? 0) + 1} / {progress?.total}）
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              {resumable && resumeStage ? `「${resumeStage.name}」から続きを作る` : "保存してアバターを作る"}
            </>
          )}
        </button>
        <p className="text-center text-xs text-slate-500">
          {stagesToMake}段階分の画像を作るので、少し時間がかかります
          {quota?.limited && (
            <>
              （今日あと <strong className="text-slate-700">{quota.remaining}</strong> 回作れます。1段階で1回）
            </>
          )}
        </p>
        {quota?.limited && quota.remaining < stagesToMake && (
          <p className="text-center text-xs font-semibold text-amber-700">
            今日の残り回数では、途中までしか作れません。足りない分は、明日の朝9時以降に「続きを作る」で作れます。
          </p>
        )}
      </div>
    </form>
  );
}

/** 番号つきの見出し（htmlFor があれば入力欄のラベルになる） */
function StepTitle({
  step,
  htmlFor,
  required,
  children,
}: {
  step: number;
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const Tag = htmlFor ? "label" : "h2";
  return (
    <Tag htmlFor={htmlFor} className="flex items-center gap-2 text-base font-bold text-slate-900">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
        {step}
      </span>
      {children}
      {required && (
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">必須</span>
      )}
    </Tag>
  );
}

/** 「写真に合わせる」＋色見本から選ぶ */
function SwatchPicker<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | "photo";
  options: { value: T; label: string; color: string }[];
  onChange: (value: T | "photo") => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-16 text-sm font-semibold text-slate-700">{label}</span>
      <button
        type="button"
        onClick={() => onChange("photo")}
        aria-pressed={value === "photo"}
        className={`rounded-full border px-3 py-1 text-sm ${
          value === "photo"
            ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-700"
            : "border-slate-200 text-slate-600 hover:bg-slate-50"
        }`}
      >
        写真に合わせる
      </button>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          aria-label={`${label}：${o.label}`}
          title={o.label}
          className={`h-7 w-7 rounded-full border-2 transition ${
            value === o.value ? "scale-110 border-indigo-600 ring-2 ring-indigo-200" : "border-white shadow"
          }`}
          style={{ backgroundColor: o.color }}
        />
      ))}
    </div>
  );
}
