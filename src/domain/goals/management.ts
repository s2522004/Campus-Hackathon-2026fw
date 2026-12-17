import type { AppDataSnapshot, Goal, GoalPriority, Milestone } from "../types";

export const priorities = { high: "高", normal: "通常", low: "低" } as const;
export const statuses = { active: "進行中", paused: "一時停止中", completed: "達成済み", archived: "アーカイブ" };
const rank = { high: 0, normal: 1, low: 2 };
export function priorityRank(priority?: GoalPriority) {
  return rank[priority ?? "normal"];
}

export function orderedGoals(goals: Goal[], archived = false) {
  return goals.filter(g => !g.deletedAt && (g.status === "archived") === archived)
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
}

export type MilestoneChange =
  | { type: "save"; id: string; title: string; targetDate: string | null; criterion?: string }
  | { type: "remove" | "toggle"; id: string };

export function changeMilestone(state: AppDataSnapshot, goalId: string, change: MilestoneChange): AppDataSnapshot {
  if (!state.goals.some(g => g.id === goalId && g.status === "active")) return state;
  const current = state.milestones.find(m => m.id === change.id);
  if (current && current.goalId !== goalId) return state;
  if (change.type === "save") {
    const title = change.title.trim();
    if (!title || title.length > 150) return state;
    const fields = { title, targetDate: change.targetDate, criterion: change.criterion?.trim() || undefined };
    if (current) {
      if (current.status === "completed") return state;
      return { ...state, milestones: state.milestones.map(m => m === current ? { ...m, ...fields } : m) };
    }
    const sortOrder = state.milestones.reduce((n, m) => m.goalId === goalId ? Math.max(n, m.sortOrder + 1) : n, 0);
    const item: Milestone = { ...fields, id: change.id, goalId, sortOrder, status: "pending" };
    return { ...state, milestones: [...state.milestones, item] };
  }
  if (!current) return state;
  if (change.type === "remove") {
    return {
      ...state,
      milestones: state.milestones.filter(m => m !== current),
      tasks: state.tasks.map(t => t.goalId === goalId && t.milestoneId === current.id ? { ...t, milestoneId: null } : t),
    };
  }
  return { ...state, milestones: state.milestones.map(m => m !== current ? m : {
    ...m, status: m.status === "completed" ? "pending" : "completed",
  }) };
}
