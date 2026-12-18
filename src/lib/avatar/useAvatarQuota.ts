"use client";

/**
 * 画像生成の「今日あと何回作れるか」と「写真の送り先のサービス」をサーバーに聞くフック。
 * 回数はサーバー側で数えている（src/lib/ai/avatarImage/rateLimit.ts）。
 */
import { useCallback, useEffect, useState } from "react";
import type { AvatarGenerationQuota, AvatarImageProviderName } from "@/domain/avatar/types";

/** 写真の送り先として画面に出す名前（null = 外部には送らない） */
export const PROVIDER_LABELS: Record<AvatarImageProviderName, string | null> = {
  cloudflare: "Cloudflare Workers AI（米国 Cloudflare 社）",
  gemini: "Google Gemini（米国 Google 社）",
  openai: "OpenAI（米国 OpenAI 社）",
  "local-mock": null,
};

export function useAvatarQuota() {
  const [quota, setQuota] = useState<AvatarGenerationQuota | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/avatar/generate", { cache: "no-store" });
      if (res.ok) setQuota((await res.json()) as AvatarGenerationQuota);
    } catch {
      // 聞けなくても作る操作はできる（回数はサーバーで確かめる）
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { quota, refresh };
}
