import type { AppDataSnapshot, Goal, TaskEvaluation } from "../types";

export const rewards = {
  XS: [100,30], S: [300,100], M: [500,200], L: [1000,500], XL: [2000,1000],
} as const;
export type GoalSize = keyof typeof rewards;
export const sizes = Object.keys(rewards) as GoalSize[];

export function suggestSize(start: string, deadline: string | null, tasks: {evaluation?: TaskEvaluation}[]): GoalSize {
  const days = deadline ? (Date.parse(deadline) - Date.parse(start)) / 86400000 : 0;
  const index = days >= 180 ? 4 : days >= 90 ? 3 : days >= 30 ? 2 : days >= 7 ? 1 : 0;
  const demanding = tasks.some(t => t.evaluation && t.evaluation.minutes >= 60 && t.evaluation.difficulty >= 4);
  return sizes[Math.min(4, index + Number(demanding))];
}

export function rewardLabel(size: GoalSize) {
  const [exp,coins] = rewards[size];
  return `${size} · ${exp} EXP / ${coins} Coin`;
}

export function trophies(state: AppDataSnapshot) {
  return state.expLogs.filter(log => log.userId === state.profile.id && log.sourceType === "goal_complete");
}

export function hasGoalLog(state: AppDataSnapshot, id: string) {
  const ids = new Set(state.tasks.filter(t => t.userId === state.profile.id && t.goalId === id).map(t => t.id));
  return state.taskLogs.some(l => l.userId === state.profile.id && ids.has(l.taskId));
}

// Only the offline demo calculates a bonus here. Signed-in accounts use the DB trigger.
export function finishGoal(state: AppDataSnapshot, goal: Goal, size: GoalSize, demo: boolean, now: string) {
  if (goal.status !== "active" || goal.deletedAt || goal.userId !== state.profile.id || !state.goals.includes(goal)) return state;
  const fixed = goal.rewardSize ?? size;
  const next = { ...state, goals: state.goals.map(g => g === goal
    ? { ...g, status: "completed" as const, updatedAt:now, rewardSize:goal.rewardExcluded ? undefined : fixed } : g) };
  if (!demo || goal.rewardExcluded || !hasGoalLog(state,goal.id) || trophies(state).some(t => t.sourceId === goal.id)) return next;
  const [expDelta,coinDelta] = rewards[fixed];
  return { ...next, profile:{ ...state.profile, totalExp:state.profile.totalExp + expDelta },
    expLogs:[{ id:"final-"+goal.id, userId:state.profile.id, sourceType:"goal_complete" as const,
      sourceId:goal.id, goalSize:fixed, expDelta, coinDelta, createdAt:now, note:goal.title }, ...state.expLogs] };
}
