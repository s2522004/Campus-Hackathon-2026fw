import type { AppDataSnapshot, Goal } from "../../domain/types";
import { applyApprovedGoalPlan } from "./localRepository";

export type GoalPlan = Parameters<typeof applyApprovedGoalPlan>[1];
type Write = (next: AppDataSnapshot, committed: (saved: AppDataSnapshot) => void) => void;

// Keep the proposed snapshot private until the same account has saved the new goal.
export function approvePlan(snapshot: AppDataSnapshot, plan: GoalPlan, write: Write,
  accept: (saved: AppDataSnapshot, goal: Goal) => void) {
  const { nextSnapshot, createdGoal } = applyApprovedGoalPlan(snapshot, plan);
  let accepted = false;
  write(nextSnapshot, saved => {
    if (accepted || saved.profile.id !== snapshot.profile.id) return;
    const goal = saved.goals.find(g => g.id === createdGoal.id && g.userId === saved.profile.id);
    if (!goal) return;
    accepted = true;
    accept(saved, goal);
  });
}
