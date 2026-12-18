import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { serverSession, verifiedUser } from "@/lib/supabase/server";
import { toggleTaskCompletionInSnapshot } from "@/lib/storage/localRepository";
import { calculateEvolutionProgress } from "@/domain/progression/achievement";
import { formatLocalDate } from "@/domain/tasks/schedule";
import type { AppDataSnapshot } from "@/domain/types";

const id = z.string().min(1).max(200);
const input = z.object({
  revision: z.number().int().positive(), taskId: id, key: id, operationId: id,
  action: z.enum(["complete", "undo"]), logId: id.optional(),
  actual: z.number().finite().optional(), timeZone: id, day: z.string().length(10),
}).strict();

export async function POST(request: NextRequest) {
  const { client, finish } = serverSession(request);
  const reply = (status: number, body: object = {}) => finish(NextResponse.json(body, { status }));
  if (!client) return reply(503);
  const user = await verifiedUser(client);
  if (!user) return reply(401);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400);
  const command = parsed.data;
  const reward = await client.rpc("record_task_reward", { cmd: command });
  if (!reward.error) return reply(200, reward.data);
  // Compatibility only while P3-B has not been deployed. Never bypass a rejected operation.
  if (reward.error.code !== "PGRST202") {
    const code = reward.error.code;
    return reply(code === "42501" ? 403 : ["P0001", "P0002", "23505"].includes(code) ? 409 : 503);
  }
  const table = client.from("account_state");
  const { data, error } = await table.select("snapshot,revision").eq("user_id", user.id).maybeSingle();
  if (error) return reply(503);
  if (!data || data.snapshot?.profile?.id !== user.id) return reply(409);
  const state = data.snapshot as AppDataSnapshot;
  const previous = state.expLogs.find(l => l.operationId === command.operationId);
  if (previous) {
    if (previous.sourceId !== command.taskId || previous.periodKey !== command.key ||
        (previous.sourceType === "task_complete") !== (command.action === "complete")) return reply(409);
    return reply(200, data);
  }
  if (Number(data.revision) !== command.revision) return reply(409);

  const now = new Date();
  try {
    // Derive the schedule day from the server clock in the device's IANA zone.
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: command.timeZone,
      year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    if (day !== command.day) return reply(409);
    const calendar = new Date(day + "T12:00:00");
    if (formatLocalDate(calendar) !== day) return reply(400);
    const result = toggleTaskCompletionInSnapshot(state, command.taskId, now, command.key, command, calendar);
    if (result.nextSnapshot === state) return reply(409);
    const snapshot = result.nextSnapshot;
    snapshot.profile.highestStageId = calculateEvolutionProgress(snapshot).currentStage.id;
    const revision = command.revision + 1;
    const written = await table.update({ snapshot, revision }).eq("user_id", user.id)
      .eq("revision", command.revision).select("revision").maybeSingle();
    if (written.error) return reply(503);
    if (!written.data) return reply(409);
    return reply(200, { snapshot, revision });
  } catch (error) {
    if (error instanceof RangeError || (error instanceof Error && error.message === "INVALID_EVALUATION")) return reply(400);
    return reply(503);
  }
}
