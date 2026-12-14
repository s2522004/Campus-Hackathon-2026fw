"use client";

import React, { useState } from "react";
import { X, Sparkles } from "lucide-react";
import type { AvatarAccessory, AvatarConfig, HairStyle } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { AvatarCanvas } from "@/components/avatar/AvatarCanvas";

interface AvatarCustomizerModalProps {
  initialName: string;
  initialConfig: AvatarConfig;
  stage: EvolutionStageDefinition;
  onSave: (displayName: string, config: AvatarConfig) => void;
  onClose: () => void;
}

const SKIN_COLORS = ["#fce1cb", "#f5cba7", "#e0ac69", "#c68642", "#8d5524"];
const HAIR_COLORS = ["#2c221e", "#4a3728", "#a5694f", "#d4a373", "#3b82f6", "#ec4899"];
const OUTFIT_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];

const HAIR_STYLES: { value: HairStyle; label: string }[] = [
  { value: "short", label: "ショート" },
  { value: "bob", label: "ボブ" },
  { value: "spiky", label: "スパイキー" },
  { value: "ponytail", label: "ポニーテール" },
];

const ACCESSORIES: { value: AvatarAccessory; label: string }[] = [
  { value: "none", label: "なし" },
  { value: "glasses", label: "メガネ" },
  { value: "headphones", label: "ヘッドホン" },
  { value: "cap", label: "キャップ" },
];

export function AvatarCustomizerModal({
  initialName,
  initialConfig,
  stage,
  onSave,
  onClose,
}: AvatarCustomizerModalProps) {
  const [name, setName] = useState(initialName);
  const [config, setConfig] = useState<AvatarConfig>(initialConfig);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">
              アバターを自分に似せてカスタマイズ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-xl bg-gradient-to-b from-indigo-50 to-slate-100 p-4">
            <AvatarCanvas
              avatarConfig={config}
              stage={stage}
              heightClassName="h-64"
            />
            <p className="mt-2 text-xs text-slate-500">
              ドラッグして3Dアバターを回転できます
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                ニックネーム
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                placeholder="あなたの名前"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                髪型
              </label>
              <div className="grid grid-cols-2 gap-2">
                {HAIR_STYLES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setConfig({ ...config, hairStyle: item.value })}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      config.hairStyle === item.value
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                アクセサリ
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ACCESSORIES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setConfig({ ...config, accessory: item.value })}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      config.accessory === item.value
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <ColorPickerRow
              label="肌の色"
              colors={SKIN_COLORS}
              selected={config.skinColor}
              onSelect={(skinColor) => setConfig({ ...config, skinColor })}
            />
            <ColorPickerRow
              label="髪の色"
              colors={HAIR_COLORS}
              selected={config.hairColor}
              onSelect={(hairColor) => setConfig({ ...config, hairColor })}
            />
            <ColorPickerRow
              label="服の色"
              colors={OUTFIT_COLORS}
              selected={config.outfitColor}
              onSelect={(outfitColor) => setConfig({ ...config, outfitColor })}
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(name.trim() || "チャレンジャー", config);
              onClose();
            }}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            このアバターで保存
          </button>
        </div>
      </div>
    </div>
  );
}

function ColorPickerRow({
  label,
  colors,
  selected,
  onSelect,
}: {
  label: string;
  colors: string[];
  selected: string;
  onSelect: (color: string) => void;
}) {
  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onSelect(c)}
            className={`h-6 w-6 rounded-full border-2 transition ${
              selected === c
                ? "scale-110 border-indigo-600 ring-2 ring-indigo-200"
                : "border-white shadow-sm"
            }`}
            style={{ backgroundColor: c }}
            aria-label={c}
          />
        ))}
      </div>
    </div>
  );
}
