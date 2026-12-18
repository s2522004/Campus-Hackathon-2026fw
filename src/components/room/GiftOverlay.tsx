"use client";

import React, { useState, type CSSProperties } from "react";
import Link from "next/link";
import type { RoomItem } from "@/domain/room/roomItems";
import { playGiftOpen } from "@/lib/sound/sfx";
import styles from "@/components/room/giftOverlay.module.css";

// 紙吹雪の飛ぶ方向と色（描画ごとに変わらないよう固定値）
const CONFETTI_COLORS = ["#f43f5e", "#f59e0b", "#10b981", "#6366f1", "#ec4899", "#0ea5e9"];
const CONFETTI = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 - Math.PI / 2;
  const distance = 120 + (i % 4) * 35;
  return {
    dx: `${Math.round(Math.cos(angle) * distance)}px`,
    dy: `${Math.round(Math.sin(angle) * distance - 40)}px`,
    rot: `${(i * 67) % 360}deg`,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    delay: `${(i % 5) * 0.03}s`,
  };
});

interface GiftOverlayProps {
  level: number;
  items: RoomItem[];
  onClose: () => void;
}

/** レベルアップのプレゼント箱。タップするとふたが飛んで、届いた家具が出てくる */
export function GiftOverlay({ level, items, onClose }: GiftOverlayProps) {
  const [opened, setOpened] = useState(false);

  const open = () => {
    if (opened) return;
    setOpened(true);
    playGiftOpen();
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="レベルアップのプレゼント">
      <p className={styles.level}>Lv.{level} 達成！</p>
      <p className={styles.title}>{opened ? "お部屋に届いたよ！" : "プレゼントが届いたよ！"}</p>

      <div className={styles.stage}>
        <div className={`${styles.rays} ${opened ? styles.raysOn : ""}`} />
        <button
          type="button"
          onClick={open}
          disabled={opened}
          aria-label="プレゼントを開ける"
          className={`${styles.box} ${opened ? styles.boxOpened : ""}`}
        >
          <span className={styles.body} />
          <span className={styles.lid}>
            <span className={`${styles.loop} ${styles.loopLeft}`} />
            <span className={`${styles.loop} ${styles.loopRight}`} />
          </span>
        </button>

        {opened && (
          <>
            {CONFETTI.map((c, i) => (
              <span
                key={i}
                className={styles.confetti}
                style={
                  { "--dx": c.dx, "--dy": c.dy, "--rot": c.rot, background: c.color, animationDelay: c.delay } as CSSProperties
                }
              />
            ))}
            <ul className={styles.items}>
              {items.map((item) => (
                <li key={item.id} className={styles.card}>
                  <span className={styles.emoji} aria-hidden="true">
                    {item.emoji}
                  </span>
                  <span className={styles.name}>{item.name}</span>
                  <span className={styles.desc}>{item.description}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {opened ? (
        <div className={styles.actions}>
          <Link href="/avatar#room" onClick={onClose} className={styles.primary}>
            お部屋を見る
          </Link>
          <button type="button" onClick={onClose} className={styles.secondary}>
            とじる
          </button>
        </div>
      ) : (
        <p className={styles.hint}>箱をタップして開けてみよう</p>
      )}
    </div>
  );
}
