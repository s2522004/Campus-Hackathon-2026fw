"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import type { AvatarUpdate, createAvatarStream } from "@/domain/avatar/updates";

export const AvatarSubscription = createContext<ReturnType<typeof createAvatarStream>["subscribe"] | null>(null);

export function useAvatarUpdates(listener: (value: AvatarUpdate) => void) {
  const subscribe = useContext(AvatarSubscription);
  const latest = useRef(listener);
  useLayoutEffect(() => { latest.current = listener; }, [listener]);
  useEffect(() => subscribe?.(value => latest.current(value)), [subscribe]);
}
