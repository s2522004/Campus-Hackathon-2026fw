import { NextResponse, type NextRequest } from "next/server";
import { avatarGrowth } from "@/domain/avatar/growth";
import { serverSession, verifiedUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { client, finish } = serverSession(request);
  const reply = (status: number, body: object = {}) => finish(NextResponse.json(body, { status }));
  if (!client) return reply(503);
  try {
    const user = await verifiedUser(client);
    if (!user) return reply(401);
    // Read the initial balance first. After the first update the snapshot contains
    // the balance and all other derived values at the same revision.
    const growth = await client.from("user_growth").select("net_coin").eq("owner_id", user.id).single();
    if (growth.error || !growth.data) return reply(503);
    const { data, error } = await client.from("account_state").select("snapshot,revision")
      .eq("user_id", user.id).maybeSingle();
    if (error) return reply(503);
    return reply(200, avatarGrowth(user.id, data ? data.revision : 0,
      data ? data.snapshot : null, growth.data.net_coin));
  } catch (error) {
    if (error instanceof Error && error.message === "GROWTH_PENDING") {
      return reply(409, { error: "GROWTH_PENDING" });
    }
    return reply(503);
  }
}
