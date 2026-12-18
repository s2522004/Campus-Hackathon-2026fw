import type { AppDataSnapshot, Task } from "../types";
import { defaultEvaluation, evaluatedFields } from "../progression/evaluation";
import { moveDate } from "../progression/records";
import { nextMonday } from "../tasks/frequencyReview";
import { formatLocalDate } from "../tasks/schedule";

export function previousGoal(state: AppDataSnapshot, id?: string | null) {
  return state.goals.find(g => g.id === id && g.userId === state.profile.id && !g.deletedAt &&
    (g.status === "completed" || (g.status === "archived" && g.archivedFrom === "completed")));
}

export function continuationOptions(state: AppDataSnapshot, id: string, now: Date) {
  if (previousGoal(state,id)?.status !== "completed") return [];
  const existing = new Set(state.tasks.filter(t => t.userId === state.profile.id && t.kind === "habit" &&
    !t.deletedAt && t.origin?.goalId === id).map(t => t.origin?.taskId));
  return state.tasks.filter(t => t.goalId === id && t.userId === state.profile.id && t.kind !== "habit" &&
    t.isActive && !t.deletedAt && (t.frequencyType === "daily" || t.frequencyType === "weekly"))
    .map(task => ({
      task, copied: existing.has(task.id),
      start: task.frequencyType === "weekly" ? nextMonday(now) : moveDate(formatLocalDate(now),1),
      fields: evaluatedFields(task.evaluation ?? defaultEvaluation),
    }));
}

// A null selection finishes the goal. A non-empty selection creates independent habits.
export function continueGoal(state: AppDataSnapshot, id: string, selection: string[] | null,
  now: Date, newId: () => string): AppDataSnapshot {
  const goal = previousGoal(state,id);
  if (goal?.status !== "completed") return state;
  const stamp = now.toISOString();
  if (selection === null) return { ...state, goals:state.goals.map(g => g === goal
    ? { ...g, status:"archived", archivedFrom:"completed", updatedAt:stamp } : g) };
  const selected = new Set(selection);
  const options = continuationOptions(state,id,now).filter(o => selected.has(o.task.id) && !o.copied);
  if (!options.length || selected.size !== options.length) return state;
  const habits = options.map(({task,start,fields}): Task => {
    const schedule = { ...task.schedule, start };
    delete schedule.end;
    return {
      id:newId(), userId:state.profile.id, kind:"habit", goalId:null, milestoneId:null,
      origin:{goalId:id,taskId:task.id}, title:task.title, description:task.description,
      schedule, frequencyType:task.frequencyType, target:task.target, conditionTags:[],
      dueDate:null, isActive:true, createdAt:stamp, updatedAt:stamp, ...fields,
    };
  });
  return { ...state, tasks:[...habits,...state.tasks] };
}
