"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
import React, { type CSSProperties } from "react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import styles from "@/components/avatar/evolutionOverlay.module.css";

// 光の粒の飛び散る方向（描画ごとに変わらないよう固定値）
const SPARKLES = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const distance = 140 + (i % 3) * 40;
  return {
    dx: `${Math.round(Math.cos(angle) * distance)}px`,
    dy: `${Math.round(Math.sin(angle) * distance)}px`,
    delay: `${1.9 + (i % 4) * 0.12}s`,
  };
});

interface EvolutionOverlayProps {
  fromStage: EvolutionStageDefinition | null;
  toStage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
  onClose: () => void;
}

/**
 * 進化時の全画面演出。AI 生成画像があればそれを、なければプレースホルダーを使う。
 * 表示したいときだけマウントする。
 */
export function EvolutionOverlay({ fromStage, toStage, avatarConfig, onClose }: EvolutionOverlayProps) {
  const { images } = useAvatarStudio();
  const srcOf = (stage: EvolutionStageDefinition) =>
    images[stage.id]?.dataUrl ?? createAvatarPlaceholderDataUrl(avatarConfig, stage);

  return (
    <div
      className={styles.overlay}
      style={{ "--aura": toStage.visualTraits.auraColor } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label="アバター進化"
    >
      <div className={styles.stage}>
        <div className={styles.glow} />
        {fromStage && <img className={`${styles.layer} ${styles.before}`} src={srcOf(fromStage)} alt="" />}
        <img className={`${styles.layer} ${styles.after}`} src={srcOf(toStage)} alt={`${toStage.name}に進化したアバター`} />
        {SPARKLES.map((s, i) => (
          <span
            key={i}
            className={styles.sparkle}
            style={{ "--dx": s.dx, "--dy": s.dy, animationDelay: s.delay } as CSSProperties}
          />
        ))}
      </div>
      <div className={styles.flash} />
      <p className={styles.message}>「{toStage.name}」に進化した！</p>
      <p className={styles.sub}>{toStage.title} — {toStage.description}</p>
      <button type="button" className={styles.button} onClick={onClose}>
        とじる
      </button>
    </div>
  );
}
