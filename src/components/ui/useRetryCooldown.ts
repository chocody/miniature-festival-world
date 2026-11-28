"use client";

import { useEffect, useState } from "react";

/** True while Date.now() < untilMs. Re-renders once at the deadline (one setTimeout, cleared on change/unmount). null → false. */
export function useRetryCooldown(untilMs: number | null): boolean {
  const [elapsedUntil, setElapsedUntil] = useState<number | null>(null);
  useEffect(() => {
    if (untilMs === null) return;
    const timer = setTimeout(() => setElapsedUntil(untilMs), Math.max(0, untilMs - Date.now()));
    return () => clearTimeout(timer);
  }, [untilMs]);
  return untilMs !== null && elapsedUntil !== untilMs;
}
