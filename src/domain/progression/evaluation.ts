import type { Task, TaskDifficulty, TaskEvaluation } from "../types";

export const evaluationVersion = "standard-v1";
export const defaultEvaluation: TaskEvaluation = { minutes: 15, difficulty: 3, contribution: 3 };

export function taskExp({ minutes, difficulty, contribution }: TaskEvaluation) {
  if (!Number.isSafeInteger(minutes) || minutes < 0 ||
      ![difficulty, contribution].every(n => Number.isInteger(n) && n >= 1 && n <= 5)) {
    throw new Error("INVALID_EVALUATION");
  }
  const time = [5, 15, 30, 60, 90, 120].filter(limit => minutes >= limit).length * 5;
  const doubled = 2 * (10 + time) + 15 * (difficulty + contribution - 2);
  return 10 * Math.floor((doubled + 10) / 20);
}

export function largeChange(from: TaskEvaluation, to: TaskEvaluation) {
  return Math.abs(from.difficulty - to.difficulty) >= 2 ||
    Math.abs(from.contribution - to.contribution) >= 2 ||
    (from.minutes > 0 && (to.minutes >= from.minutes * 2 || to.minutes * 2 <= from.minutes)) ||
    Math.abs(taskExp(from) - taskExp(to)) >= 30;
}

export function evaluatedFields(evaluation: TaskEvaluation) {
  const difficulty: TaskDifficulty = evaluation.difficulty <= 2 ? "easy" : evaluation.difficulty >= 4 ? "hard" : "normal";
  return { difficulty, evaluation, expReward: taskExp(evaluation) };
}

export function taskReward(task: Task) {
  return task.evaluation ? taskExp(task.evaluation) : task.expReward;
}
