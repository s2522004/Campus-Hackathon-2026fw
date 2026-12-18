import type { AppDataSnapshot, TaskRecordCommand } from "../types";
import { completionSchema, eventSchema, type AvatarEvent, type AvatarGrowthData,
  type CompletionResponse } from "../../types/avatar-contract";
import { avatarGrowth } from "./growth";
import { growthLevel } from "../progression/rules";

export type AvatarUpdate = CompletionResponse | {
  readonly growth: AvatarGrowthData;
  readonly events: readonly AvatarEvent[];
  readonly occurrence?: undefined;
};

function changed(a: Record<string, number>, b: Record<string, number>) {
  return Object.keys(a).length !== Object.keys(b).length || Object.keys(a).some(k => a[k] !== b[k]);
}

function update(before: AppDataSnapshot, after: AppDataSnapshot, growth: AvatarGrowthData,
  prior: AvatarGrowthData | undefined, command?: TaskRecordCommand): AvatarUpdate {
  const stateVersion = growth.stateVersion;
  const fresh = after.expLogs.slice(0, Math.max(0, after.expLogs.length - before.expLogs.length));
  const entry = command && fresh.find(x => x.operationId === command.operationId &&
    x.sourceId === command.taskId && x.periodKey === command.key);
  const occurredAt = entry?.createdAt ?? fresh[0]?.createdAt ?? new Date().toISOString();
  const events: AvatarEvent[] = [];
  function emit(data: Omit<AvatarEvent, "eventId" | "stateVersion" | "occurredAt">) {
    events.push(eventSchema.parse({ eventId: stateVersion + ":" + events.length,
      stateVersion, occurredAt, ...data }));
  }
  let occurrence: CompletionResponse["occurrence"] | undefined;
  if (command) {
    if (!entry) return { growth, events: [] };
    const { taskId, key, action } = command;
    const log = (action === "undo" ? before : after).taskLogs.find(x =>
      x.taskId === taskId && x.periodKey === key && (action === "complete" || x.id === command.logId));
    if (!log) return { growth, events: [] };
    const occurrenceId = log.id;
    if (action === "undo") {
      occurrence = { id: occurrenceId, status: "pending", completedAt: null };
      emit({ type: "STATE_RESTORED", taskId, occurrenceId });
    } else {
      occurrence = { id: occurrenceId, status: "completed", completedAt: log.completedAt };
      emit({ type: "TASK_COMPLETED", taskId, occurrenceId, animationId: "celebrate",
        gainedExp: entry.expDelta, gainedCoins: entry.coinDelta });
    }
  }
  if (command?.action !== "undo") {
    if (growth.level > growthLevel(before.profile.totalExp).level) {
      emit({ type: "LEVEL_UP", animationId: "celebrate" });
    }
    for (const goal of after.goals) {
      if (goal.status !== "completed" || goal.deletedAt) continue;
      const old = before.goals.find(g => g.id === goal.id);
      if (old && !old.deletedAt && (old.status === "active" || old.status === "paused")) {
        const award = fresh.find(log => log.sourceType === "goal_complete" && log.sourceId === goal.id);
        emit({ type: "GOAL_COMPLETED", goalId: goal.id, animationId: "goal_evolution",
          ...(award ? { gainedExp:award.expDelta, gainedCoins:award.coinDelta } : {}) });
      }
    }
    for (const bonus of fresh) {
      if (bonus.sourceType !== "bonus" || bonus.expDelta <= 0 || !bonus.sourceId.startsWith("[")) continue;
      const [scope, id, unit, count] = JSON.parse(bonus.sourceId);
      emit({ type: "STREAK_ACHIEVED", streak: { scope, unit, count },
        ...(scope === "task" ? { taskId: id } : scope === "goal" ? { goalId: id } : {}),
        animationId: bonus.hundredDays ? "streak_100" : "celebrate",
        gainedExp: bonus.expDelta, gainedCoins: bonus.coinDelta });
    }
  }
  if (prior && (changed(prior.conditions, growth.conditions) ||
      changed(prior.goalConditions, growth.goalConditions))) emit({ type: "CONDITION_CHANGED" });
  return occurrence ? completionSchema.parse({ occurrence, growth, events }) :
    { growth, events: Object.freeze(events) };
}

// One stream per mounted account. Late subscribers receive state only.
export function createAvatarStream(userId: string, revision: number, snapshot: AppDataSnapshot, coins: number) {
  type Listener = (value: AvatarUpdate) => void;
  const listeners = new Set<Listener>();
  let current: AvatarGrowthData | undefined;
  try { current = avatarGrowth(userId, revision, revision ? snapshot : null, coins); }
  catch { /* Pre-migration accounts synchronize on their next save. */ }
  function notify(listener: Listener, value: AvatarUpdate) {
    try { listener(Object.freeze(value)); } catch { /* Rendering cannot invalidate a save. */ }
  }
  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      if (current) notify(listener, { growth: current, events: [] });
      return () => { listeners.delete(listener); };
    },
    commit(version: number, next: AppDataSnapshot, command?: TaskRecordCommand) {
      if (version <= revision || next.profile.id !== userId) return "更新対象外の応答";
      const previous = snapshot;
      const adjacent = version === revision + 1;
      revision = version;
      snapshot = next;
      const prior = current;
      current = undefined;
      try { current = avatarGrowth(userId, version, next, coins); } catch { return "成長データの検証失敗"; }
      let value: AvatarUpdate = { growth: current, events: [] };
      let issue = adjacent ? "" : "保存版が飛んだため状態のみ同期";
      if (adjacent) {
        try {
          value = update(previous, next, current, prior, command);
          if (command && !value.occurrence) issue = "対応する達成記録なし";
        }
        catch { issue = "イベントの検証失敗"; }
      }
      listeners.forEach(listener => notify(listener, value));
      return issue;
    },
  };
}
