"use client";

/* eslint-disable @next/next/no-img-element -- data URL のプレビューを表示するため */
import React, { useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarAppearance } from "@/domain/avatar/types";
import {
  AVATAR_GLASSES_OPTIONS,
  AVATAR_HAIR_COLORS,
  AVATAR_SKIN_TONES,
  DEFAULT_AVATAR_APPEARANCE,
  DEFAULT_AVATAR_IMAGE_STYLE,
  IDEAL_AVATAR_EXAMPLES,
  findStageById,
} from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { cropFace } from "@/lib/image/cropFace";
import { saveIdealSettings, saveReferencePhoto, useAvatarStudio } from "@/lib/storage/avatarStore";
import { useAvatarGeneration } from "@/lib/avatar/useAvatarGeneration";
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
    const ideal = {
      currentDescription: currentDescription.trim(),
      idealDescription: idealDescription.trim(),
      style: studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE,
      appearance,
    };
    try {
      saveIdealSettings(ideal);
      saveReferencePhoto(photo);
    } catch (err) {
      return setFormError(err instanceof Error ? err.message : "保存に失敗しました");
    }
    const ok = await generateAll({ avatarConfig, ideal, referencePhoto: photo });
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
              disabled={cameraOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              カメラで撮影
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <ImagePlus className="h-4 w-4" />
              写真を選ぶ
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handlePhotoChange} />
            </label>
            {photo && (
              <button
                type="button"
                onClick={() => {
                  setPhoto(null);
                  setPhotoNotice(null);
                }}
                className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                写真を削除
              </button>
            )}
          </div>
        </div>
        {photoNotice && <p className="text-sm text-amber-700">{photoNotice}</p>}
        <p className="flex items-start gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-600" />
          写真はこの端末にだけ保存され、画像を作るときだけ AI に送られます。
        </p>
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

        <button
          type="submit"
          disabled={isGenerating || isProcessingPhoto || !idealDescription.trim()}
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
              保存してアバターを作る
            </>
          )}
        </button>
        <p className="text-center text-xs text-slate-500">4段階分の画像を作るので、少し時間がかかります</p>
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
