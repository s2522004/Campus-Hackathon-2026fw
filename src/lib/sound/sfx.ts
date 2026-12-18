"use client";

/**
 * 効果音（Web Audio API でその場で合成する。音声ファイル不要・ライセンスの心配なし）。
 *  - playTaskComplete : タスク完了（「ピコン」と鳴る短い音）
 *  - playLevelUp   : レベルアップ（「ピロリロリン」と上がる短いアルペジオ）
 *  - playEvolution : 進化（EvolutionOverlay の演出に合わせた 約3秒の音）
 *  - playGoalAchieved : 最終段階（理想の自分）に到達（進化の音のあとに続く、お祝いのファンファーレ 約2.5秒）
 *
 * ブラウザは「ユーザー操作のあと」でないと音を鳴らせない。タスク完了ボタンを押した直後に鳴るので問題ない。
 * ミュート設定は localStorage に保存し、useSoundEnabled で画面から読める。
 */
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "goal_evolution_sound_v1";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

// ---------------------------------------------------------------------------
// ミュート設定
// ---------------------------------------------------------------------------
function readEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(STORAGE_KEY) !== "off";
}

export function setSoundEnabled(enabled: boolean): void {
  window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  listeners.forEach((l) => l());
  if (enabled) playLevelUp(); // オンにしたとき試しに鳴らす
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readEnabled,
    () => true,
  );
}

// ---------------------------------------------------------------------------
// 合成のための小さな部品
// ---------------------------------------------------------------------------
function getContext(): AudioContext | null {
  if (typeof window === "undefined" || !readEnabled()) return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** 音の高さ（ドレミ）→ 周波数。例: note(72) = C5 */
function note(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 1音鳴らす（アタックが速く、自然に消える音量カーブ） */
function tone(
  ac: AudioContext,
  out: AudioNode,
  { freq, start, duration, type = "triangle", volume = 0.25, glideTo }: {
    freq: number;
    start: number;
    duration: number;
    type?: OscillatorType;
    volume?: number;
    glideTo?: number;
  },
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

/** キラキラ（高い音をランダムに散らす） */
function sparkle(ac: AudioContext, out: AudioNode, start: number, count: number, spread: number) {
  for (let i = 0; i < count; i++) {
    tone(ac, out, {
      freq: note(96 + Math.floor(Math.random() * 12)),
      start: start + Math.random() * spread,
      duration: 0.18,
      type: "sine",
      volume: 0.06,
    });
  }
}

/** ノイズの「シュワッ」（進化の光るタイミング用） */
function whoosh(ac: AudioContext, out: AudioNode, start: number, duration: number, volume: number) {
  const length = Math.floor(ac.sampleRate * duration);
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(800, start);
  filter.frequency.exponentialRampToValueAtTime(6000, start + duration);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(volume, start);
  src.connect(filter).connect(gain).connect(out);
  src.start(start);
}

function master(ac: AudioContext, volume: number): GainNode {
  const gain = ac.createGain();
  gain.gain.value = volume;
  gain.connect(ac.destination);
  return gain;
}

// ---------------------------------------------------------------------------
// 効果音
// ---------------------------------------------------------------------------

/** タスク完了：ソ→ドの「ピコン」（約0.3秒。何度押してもうるさくないよう控えめに） */
export function playTaskComplete(): void {
  const ac = getContext();
  if (!ac) return;
  const out = master(ac, 0.7);
  const t = ac.currentTime + 0.02;
  tone(ac, out, { freq: note(79), start: t, duration: 0.09, type: "triangle", volume: 0.16 });
  tone(ac, out, { freq: note(84), start: t + 0.08, duration: 0.22, type: "triangle", volume: 0.18 });
  sparkle(ac, out, t + 0.1, 2, 0.15);
}

/** レベルアップ：ド・ミ・ソ・ド↑と駆け上がって、和音で締める（約0.9秒） */
export function playLevelUp(): void {
  const ac = getContext();
  if (!ac) return;
  const out = master(ac, 0.8);
  const t = ac.currentTime + 0.02;
  [72, 76, 79, 84].forEach((n, i) => {
    tone(ac, out, { freq: note(n), start: t + i * 0.07, duration: 0.18, type: "square", volume: 0.07 });
    tone(ac, out, { freq: note(n), start: t + i * 0.07, duration: 0.22, type: "triangle", volume: 0.18 });
  });
  [84, 88, 91].forEach((n) => tone(ac, out, { freq: note(n), start: t + 0.3, duration: 0.6, type: "triangle", volume: 0.12 }));
  sparkle(ac, out, t + 0.3, 6, 0.4);
}

/** プレゼントを開ける：ポンッ（ふたが飛ぶ）→ キラキラと上がっていく音（約1秒） */
export function playGiftOpen(): void {
  const ac = getContext();
  if (!ac) return;
  const out = master(ac, 0.8);
  const t = ac.currentTime + 0.02;
  tone(ac, out, { freq: note(60), start: t, duration: 0.12, type: "sine", volume: 0.3, glideTo: note(84) });
  whoosh(ac, out, t + 0.05, 0.35, 0.12);
  [76, 79, 84, 88, 91].forEach((n, i) =>
    tone(ac, out, { freq: note(n), start: t + 0.18 + i * 0.06, duration: 0.3, type: "triangle", volume: 0.13 }),
  );
  sparkle(ac, out, t + 0.3, 8, 0.6);
}

/**
 * 進化：EvolutionOverlay の演出に合わせる
 *   0〜1.4秒 力をためる（音がうなりながら上がる）
 *   1.4秒   光る（シュワッ＋ジャーン）
 *   1.9秒〜 新しい姿が出る（ファンファーレ）
 */
export function playEvolution(): void {
  const ac = getContext();
  if (!ac) return;
  const out = master(ac, 0.8);
  const t = ac.currentTime + 0.02;

  // ため
  tone(ac, out, { freq: note(48), start: t, duration: 1.4, type: "sawtooth", volume: 0.05, glideTo: note(72) });
  tone(ac, out, { freq: note(55), start: t, duration: 1.4, type: "triangle", volume: 0.1, glideTo: note(79) });

  // 光る
  whoosh(ac, out, t + 1.35, 0.6, 0.25);
  [60, 64, 67, 72].forEach((n) => tone(ac, out, { freq: note(n), start: t + 1.4, duration: 1.2, type: "triangle", volume: 0.12 }));

  // ファンファーレ（ソ・ソ・ソ・ド〜）
  const fanfare: [number, number, number][] = [
    [79, 0, 0.12],
    [79, 0.14, 0.12],
    [79, 0.28, 0.12],
    [84, 0.42, 0.9],
  ];
  fanfare.forEach(([n, offset, duration]) => {
    tone(ac, out, { freq: note(n), start: t + 1.9 + offset, duration, type: "square", volume: 0.06 });
    tone(ac, out, { freq: note(n), start: t + 1.9 + offset, duration, type: "triangle", volume: 0.16 });
  });
  [72, 76, 79].forEach((n) => tone(ac, out, { freq: note(n), start: t + 2.32, duration: 1.0, type: "triangle", volume: 0.1 }));
  sparkle(ac, out, t + 1.9, 14, 1.2);
}

/**
 * 最終段階（理想の自分）に到達：目標達成を祝うファンファーレ。
 * 進化の音（playEvolution）が終わるころに鳴らす。
 *   ド・ミ・ソ・ド〜（駆け上がり）→ 主和音を長く鳴らす → キラキラ
 */
export function playGoalAchieved(): void {
  const ac = getContext();
  if (!ac) return;
  const out = master(ac, 0.8);
  const t = ac.currentTime + 0.02;

  // 駆け上がり（タタタ・ターン）
  const run: [number, number, number][] = [
    [72, 0, 0.14],
    [76, 0.15, 0.14],
    [79, 0.3, 0.14],
    [84, 0.45, 0.7],
  ];
  run.forEach(([n, offset, duration]) => {
    tone(ac, out, { freq: note(n), start: t + offset, duration, type: "square", volume: 0.05 });
    tone(ac, out, { freq: note(n), start: t + offset, duration, type: "triangle", volume: 0.15 });
  });
  // 2回目は少し高く、明るく締める
  const second: [number, number, number][] = [
    [77, 1.0, 0.14],
    [81, 1.15, 0.14],
    [84, 1.3, 0.14],
    [88, 1.45, 1.1],
  ];
  second.forEach(([n, offset, duration]) => {
    tone(ac, out, { freq: note(n), start: t + offset, duration, type: "square", volume: 0.05 });
    tone(ac, out, { freq: note(n), start: t + offset, duration, type: "triangle", volume: 0.15 });
  });
  // 主和音（低いほうで支える）
  [48, 60, 64, 67].forEach((n) => tone(ac, out, { freq: note(n), start: t + 1.45, duration: 1.4, type: "triangle", volume: 0.09 }));
  sparkle(ac, out, t + 1.45, 20, 1.2);
}
