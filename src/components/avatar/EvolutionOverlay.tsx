"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
import React, { useEffect, type CSSProperties } from "react";
import { Trophy } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";
import { getSortedStages } from "@/domain/avatar/rules";
import { playGoalAchieved } from "@/lib/sound/sfx";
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

// 最終段階の紙吹雪（描画ごとに変わらないよう固定値）
const CONFETTI_COLORS = ["#fbbf24", "#f472b6", "#60a5fa", "#34d399", "#a78bfa", "#fb923c"];
const CONFETTI = Array.from({ length: 48 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  delay: `${2.0 + ((i * 7) % 16) * 0.1}s`,
  duration: `${2.6 + (i % 5) * 0.35}s`,
  drift: `${((i * 53) % 120) - 60}px`,
  spin: `${360 + (i % 4) * 180}deg`,
  wide: i % 3 === 0,
}));

/** 最終段階（理想の自分）か */
function isFinalStage(stage: EvolutionStageDefinition): boolean {
  const stages = getSortedStages();
  return stage.stageNumber === stages[stages.length - 1]?.stageNumber;
}

interface EvolutionOverlayProps {
  fromStage: EvolutionStageDefinition | null;
  toStage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
  onClose: () => void;
}

/**
 * 進化時の全画面演出。AI 生成画像があればそれを、なければプレースホルダーを使う。
 * 表示したいときだけマウントする。
 *
 * 最終段階（理想の自分）に着いたときは、目標達成のお祝いとして特別な演出にする：
 * 金色の光・紙吹雪・トロフィー・「理想の自分に到達！」・お祝いのファンファーレ（進化の音のあと）。
 */
export function EvolutionOverlay({ fromStage, toStage, avatarConfig, onClose }: EvolutionOverlayProps) {
  const { images } = useAvatarStudio();
  const srcOf = (stage: EvolutionStageDefinition) =>
    images[stage.id]?.dataUrl ?? createAvatarPlaceholderDataUrl(avatarConfig, stage);
  const final = isFinalStage(toStage);

  // 最終段階：進化の音が終わるころに、お祝いのファンファーレを足す
  useEffect(() => {
    if (!final) return;
    const timer = window.setTimeout(playGoalAchieved, 3000);
    return () => window.clearTimeout(timer);
  }, [final]);

  return (
    <div
      className={`${styles.overlay} ${final ? styles.final : ""}`}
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
      {final ? (
        <>
          <div className={styles.confetti} aria-hidden>
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                className={`${styles.piece} ${c.wide ? styles.pieceWide : ""}`}
                style={
                  {
                    left: c.left,
                    background: c.color,
                    animationDelay: c.delay,
                    animationDuration: c.duration,
                    "--drift": c.drift,
                    "--spin": c.spin,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div className={styles.trophy} aria-hidden>
            <Trophy className="h-8 w-8" />
          </div>
          <p className={`${styles.message} ${styles.finalMessage}`}>理想の自分に到達！</p>
          <p className={styles.sub}>
            ここまで積み重ねてきた努力が、理想の姿になりました。
            <br />
            目標達成、おめでとう！
          </p>
          <p className={styles.stageNote}>
            「{toStage.name}」{toStage.title}
          </p>
          <button type="button" className={styles.button} onClick={onClose}>
            やったね！
          </button>
        </>
      ) : (
        <>
          <p className={styles.message}>「{toStage.name}」に進化した！</p>
          <p className={styles.sub}>{toStage.title} — {toStage.description}</p>
          <button type="button" className={styles.button} onClick={onClose}>
            とじる
          </button>
        </>
      )}
    </div>
  );
}
