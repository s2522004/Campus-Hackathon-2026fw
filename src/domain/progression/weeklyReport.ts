import { z } from "zod";
import type { AppDataSnapshot } from "../types";
import { growthRecords, moveDate } from "./records";

const count = z.number().int().safe().nonnegative();
const totals = z.object({ done: count, missed: count, activeDays: count.max(7) }).strict()
  .refine(s => s.activeDays <= s.done && (s.done === 0) === (s.activeDays === 0));
export const weeklyInput = z.object({
  week: totals, previous: totals, externalProvider: z.enum(["gemini","openai"]).optional(),
}).strict();
export type WeeklyInput = z.infer<typeof weeklyInput>;
const line = z.string().trim().min(1).max(300);
export const weeklyText = z.object({ reflection: line, nextStep: line }).strict();
export const weeklyReport = z.object({
  start: z.string().date(), week: totals, previous: totals,
  text: weeklyText, source: z.enum(["gemini","openai","local-fallback"]),
  memo: z.string().max(1000),
}).strict();
export type WeeklyReport = z.infer<typeof weeklyReport>;

export function previousMonday(today: string) {
  const weekday = new Date(today + "T12:00:00").getDay();
  return moveDate(today, -7 - (weekday + 6) % 7);
}

export function weekPair(state: AppDataSnapshot, start: string) {
  const summarize = (end: string) => {
    const { done, missed, activeDays } = growthRecords(state, end, 7);
    return { done, missed, activeDays };
  };
  return { week: summarize(moveDate(start, 6)), previous: summarize(moveDate(start, -1)) };
}

export function localReport({ week, previous }: WeeklyInput) {
  const { done, missed, activeDays } = week;
  const difference = done - previous.done;
  const comparison = !previous.done && !previous.missed ? "" : !difference
    ? "前の週と同じ達成数でした。"
    : `前の週より達成が${Math.abs(difference)}件${difference > 0 ? "増え" : "減り"}ました。`;
  const reflection = done ? `${activeDays}日間で${done}件を達成しました。${comparison}`
    : missed ? "予定に取り組みにくい週でした。何が負担だったかを振り返ってみましょう。"
    : "この週は確定した記録がありません。メモだけでも残せます。";
  const nextStep = missed ? "負担に感じたタスクを一つ選び、目標詳細で所要時間や頻度を見直してみましょう。"
    : done ? "取り組みやすかった時間帯をメモし、次の予定にも取り入れてみましょう。"
    : "次に取り組みたい小さな行動を一つ書いてみましょう。";
  return { reflection, nextStep };
}

export function updateWeeklyReport(state: AppDataSnapshot, start: string, today: string,
  value: WeeklyReport | null) {
  if (!z.string().date().safeParse(start).success || new Date(start + "T12:00:00").getDay() !== 1 ||
      start > previousMonday(today)) return state;
  const reports = { ...state.weeklyReports };
  if (value === null) {
    if (!reports[start]) return state;
    delete reports[start];
  } else {
    const parsed = weeklyReport.safeParse(value);
    if (!parsed.success || parsed.data.start !== start) return state;
    reports[start] = parsed.data;
  }
  return { ...state, weeklyReports: reports };
}
