"use client";

/* eslint-disable @next/next/no-img-element -- data URL のプレビューを表示するため */
import React, { useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2, Sparkles, Trash2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarImageStyle } from "@/domain/avatar/types";
import {
  AVATAR_IMAGE_STYLES,
  DEFAULT_AVATAR_IMAGE_STYLE,
  IDEAL_AVATAR_EXAMPLES,
  findStageById,
} from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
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
 * 本人写真（任意・カメラ撮影 or 画像選択）・今の見た目・理想の姿・絵柄を入力し、全進化段階の画像を生成する。
 */
export function IdealAvatarForm({ avatarConfig, onCompleted }: IdealAvatarFormProps) {
  const studio = useAvatarStudio();
  const [currentDescription, setCurrentDescription] = useState(studio.ideal?.currentDescription ?? "");
  const [idealDescription, setIdealDescription] = useState(studio.ideal?.idealDescription ?? "");
  const [style, setStyle] = useState<AvatarImageStyle>(studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE);
  const [photo, setPhoto] = useState<string | null>(studio.referencePhoto);
  const [formError, setFormError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const { generateAll, progress, error: generationError, isGenerating } = useAvatarGeneration();

  async function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setFormError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setFormError("画像ファイルを選択してください");
    if (file.size > PHOTO_MAX_BYTES) return setFormError("写真は 10MB 以下にしてください");
    try {
      // 顔がわかる程度に縮小（保存容量と API 送信量を抑える）
      setPhoto(await compressImageDataUrl(file, { maxSize: 768, quality: 0.85 }));
    } catch {
      setFormError("写真を読み込めませんでした");
    }
  }

  async function handleCameraCapture(dataUrl: string) {
    setCameraOpen(false);
    setFormError(null);
    try {
      setPhoto(await compressImageDataUrl(dataUrl, { maxSize: 768, quality: 0.85 }));
    } catch {
      setFormError("撮影した写真を読み込めませんでした");
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const ideal = { currentDescription: currentDescription.trim(), idealDescription: idealDescription.trim(), style };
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
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* 本人写真 */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800">あなたの写真（任意）</h2>
        <p className="text-xs text-slate-500">
          カメラで顔を撮影するか写真を選ぶと、より本人に似たアバターになります。写真はこの端末にのみ保存され、画像生成のときだけ画像生成AIのサービスに送信されます。
        </p>
        <div className="flex items-center gap-4">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 text-xs text-slate-400">
            {photo ? <img src={photo} alt="写真のプレビュー" className="h-full w-full object-cover" /> : "未設定"}
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              disabled={cameraOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
              カメラで撮影
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <ImagePlus className="h-3.5 w-3.5" />
              写真を選ぶ
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handlePhotoChange} />
            </label>
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                写真を削除
              </button>
            )}
          </div>
        </div>
        {cameraOpen && <CameraCapture onCapture={handleCameraCapture} onClose={() => setCameraOpen(false)} />}
      </section>

      {/* 今の見た目 */}
      <section className="space-y-2">
        <label htmlFor="currentDescription" className="text-sm font-bold text-slate-800">
          今のあなたの見た目（補足）
        </label>
        <p className="text-xs text-slate-500">髪型や色は 3D アバターの設定も使います。それ以外の特徴があれば書いてください。</p>
        <textarea
          id="currentDescription"
          value={currentDescription}
          onChange={(e) => setCurrentDescription(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="例：少しぽっちゃり体型、パーカーをよく着ている、猫背ぎみ"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </section>

      {/* 理想の姿 */}
      <section className="space-y-2">
        <label htmlFor="idealDescription" className="text-sm font-bold text-slate-800">
          目標を達成したときの「理想の自分」
        </label>
        <textarea
          id="idealDescription"
          value={idealDescription}
          onChange={(e) => setIdealDescription(e.target.value)}
          rows={4}
          maxLength={1000}
          required
          placeholder="例：引き締まった体型で、自信のある笑顔。おしゃれな服を着こなしている"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {IDEAL_AVATAR_EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => setIdealDescription((v) => (v ? `${v}\n${ex.text}` : ex.text))}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
            >
              ＋ {ex.label}の例
            </button>
          ))}
        </div>
      </section>

      {/* 絵柄 */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-slate-800">画像の絵柄</legend>
        <div className="grid grid-cols-3 gap-2">
          {AVATAR_IMAGE_STYLES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setStyle(s.value)}
              className={`rounded-lg border px-3 py-2 text-left transition ${
                style === s.value
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <span className="block text-xs font-semibold">{s.label}</span>
              <span className="block text-[11px] text-slate-500">{s.description}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={isGenerating || !idealDescription.trim()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {isGenerating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            「{generatingStage?.name}」を生成中…（{(progress?.done ?? 0) + 1} / {progress?.total}）
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            保存して進化段階のアバターを生成
          </>
        )}
      </button>
    </form>
  );
}
