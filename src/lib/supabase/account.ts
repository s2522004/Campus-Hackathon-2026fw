import type { AppDataSnapshot } from "@/domain/types";
import { createInitialSnapshot } from "@/lib/storage/localRepository";
import { getSupabaseClient } from "./client";

export async function loadAccount(userId: string) {
  const client = getSupabaseClient()!;
  const [state, growth, profile] = await Promise.all([
    client.from("account_state").select("snapshot,revision").eq("user_id", userId).maybeSingle(),
    client.from("user_growth").select("net_coin").eq("owner_id", userId).single(),
    client.from("profiles").select("display_name").eq("id", userId).single(),
  ]);
  if (state.error || growth.error || profile.error) throw new Error("ACCOUNT_READ_FAILED");
  // The legacy snapshot cannot grant spendable currency.
  const coins = Number(growth.data.net_coin);
  if (state.data) return {
    snapshot: state.data.snapshot as AppDataSnapshot, revision: Number(state.data.revision), coins,
  };

  const snapshot = createInitialSnapshot();
  snapshot.profile = { ...snapshot.profile, id: userId, displayName: profile.data.display_name, totalExp: 0 };
  snapshot.goals = [];
  snapshot.tasks = [];
  snapshot.milestones = [];
  return { snapshot, revision: 0, coins };
}

export async function saveAccount(snapshot: AppDataSnapshot, revision: number) {
  const table = getSupabaseClient()!.from("account_state");
  const userId = snapshot.profile.id;
  const query = revision === 0
    ? table.insert({ user_id: userId, snapshot })
    : table.update({ snapshot, revision: revision + 1 })
        .eq("user_id", userId).eq("revision", revision);
  const { data, error } = await query.select("revision,snapshot").maybeSingle();
  if (error && error.code !== "23505") throw error;
  if (!data) throw new Error("conflict");
  return { revision: Number(data.revision), snapshot: data.snapshot as AppDataSnapshot };
}
