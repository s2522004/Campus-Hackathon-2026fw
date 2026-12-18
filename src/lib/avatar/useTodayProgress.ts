"use client";

import { useMemo } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { isTaskCompletedInCurrentPeriod, isTaskForToday } from "@/domain/tasks/schedule";

/** 今日やるタスクの数と、そのうち完了した数（ホームの「今日やること」と同じ数え方） */
export function useTodayProgress(): { total: number; done: number } {
  const { snapshot } = useGoalStore();
  return useMemo(() => {
    const todays = snapshot.tasks.filter((t) => isTaskForToday(t, snapshot.taskLogs));
    return {
      total: todays.length,
      done: todays.filter((t) => isTaskCompletedInCurrentPeriod(t, snapshot.taskLogs)).length,
    };
  }, [snapshot.tasks, snapshot.taskLogs]);
}
