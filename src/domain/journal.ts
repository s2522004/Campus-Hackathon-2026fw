import type { TaskLog } from "./types";
import { formatLocalDate } from "./tasks/schedule";
import { moveDate } from "./progression/records";

export const inks = [
  ["常緑", "#286352"], ["藍染", "#345683"], ["葡萄", "#72508c"],
  ["木苺", "#9e405c"], ["煉瓦", "#a0442b"], ["琥珀", "#896018"],
] as const;
export const defaultInk = inks[0][1];
export const validInk = (value: unknown): value is string => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);

// Preserve the chosen pigment for decoration. Darken only where white text needs contrast.
export function readableInk(value: string) {
  const hex = validInk(value) ? value : defaultInk;
  const rgb = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
  const weights = [0.2126,0.7152,0.0722];
  for (let step=100; step>=0; step--) {
    const channels = rgb.map(c => Math.round(c * step / 100));
    const light = channels.reduce((sum,c,i) => {
      const s = c / 255;
      return sum + weights[i] * (s <= 0.04045 ? s / 12.92 : ((s+0.055)/1.055)**2.4);
    },0);
    if (1.05/(light+0.05) >= 4.6) return "#" + channels.map(c => c.toString(16).padStart(2,"0")).join("");
  }
  return "#000000";
}

export function stampDays(today: string, logs: TaskLog[], userId: string) {
  const dates = new Set(logs.filter(log => log.userId === userId).map(log => formatLocalDate(new Date(log.completedAt))));
  return Array.from({length:7}, (_,i) => {
    const day = moveDate(today,i-6);
    return { day, marked:dates.has(day) };
  });
}
