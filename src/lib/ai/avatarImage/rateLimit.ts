/**
 * アバター画像生成の回数制限（1人1日あたり）。
 *
 * Cloudflare の無料枠（1日 10,000 Neurons）はアプリ全体で共有なので、1人が何度も作り直して
 * ほかの人が作れなくならないようにする。1回 ≒ 37 Neurons。
 *  - 上限は AVATAR_DAILY_LIMIT（未設定なら 20 回）。1人分を最初から作る（4段階＋全身）と 5〜8 回
 *  - 「1日」は無料枠と同じく UTC の日付（日本時間の朝9時に切り替わる）
 *  - 生成に失敗した回は数えない（reserve で仮に数え、失敗したら release で戻す）
 *
 * 注意：回数はサーバーのメモリに持っている。サーバーを起動し直すと 0 に戻り、
 * Vercel のように複数のサーバーで動く環境では、サーバーごとに別々に数える。
 * きちんと数えるにはデータベースに保存する必要がある（アバター画像の保存先と一緒に担当Aと相談）。
 */

const DEFAULT_DAILY_LIMIT = 20;

export function getAvatarDailyLimit(): number {
  const value = Number(process.env.AVATAR_DAILY_LIMIT);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_DAILY_LIMIT;
}

interface Usage {
  day: string;
  count: number;
}

// 開発中の再読み込み（HMR）でも数え直しにならないよう、globalThis に置く
const store = ((globalThis as { __avatarGenerationUsage?: Map<string, Usage> }).__avatarGenerationUsage ??= new Map());

/** 今日（UTC の日付 = 日本時間の朝9時に切り替わる） */
function today(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function usageOf(userId: string, now: Date): Usage {
  const day = today(now);
  const usage = store.get(userId);
  if (usage && usage.day === day) return usage;
  const fresh = { day, count: 0 };
  store.set(userId, fresh);
  return fresh;
}

/** 今日あと何回作れるか */
export function getRemainingGenerations(userId: string, now = new Date()): { remaining: number; limit: number } {
  const limit = getAvatarDailyLimit();
  return { remaining: Math.max(0, limit - usageOf(userId, now).count), limit };
}

/** 1回分を使う。上限に達していれば false（使わない） */
export function reserveGeneration(userId: string, now = new Date()): boolean {
  const usage = usageOf(userId, now);
  if (usage.count >= getAvatarDailyLimit()) return false;
  usage.count++;
  return true;
}

/** 生成に失敗したときに、reserve した1回分を戻す */
export function releaseGeneration(userId: string, now = new Date()): void {
  const usage = usageOf(userId, now);
  usage.count = Math.max(0, usage.count - 1);
}
