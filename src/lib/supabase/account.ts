import type { AppDataSnapshot } from "@/domain/types";
import { createInitialSnapshot } from "@/lib/storage/localRepository";
import { getSupabaseClient } from "./client";

export async function loadAccount(userId: string) {
  const { data, error } = await getSupabaseClient()!.from("account_state")
    .select("snapshot,revision").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (data) return { snapshot: data.snapshot as AppDataSnapshot, revision: Number(data.revision) };

  const snapshot = createInitialSnapshot();
  snapshot.profile = { ...snapshot.profile, id: userId, totalExp: 0 };
  snapshot.goals = [];
  snapshot.tasks = [];
  snapshot.milestones = [];
  return { snapshot, revision: 0 };
}

export async function saveAccount(snapshot: AppDataSnapshot, revision: number) {
  const table = getSupabaseClient()!.from("account_state");
  const userId = snapshot.profile.id;
  const query = revision === 0
    ? table.insert({ user_id: userId, snapshot })
    : table.update({ snapshot, revision: revision + 1 })
        .eq("user_id", userId).eq("revision", revision);
  const { data, error } = await query.select("revision").maybeSingle();
  if (error && error.code !== "23505") throw error;
  if (!data) throw new Error("conflict");
  return Number(data.revision);
}
