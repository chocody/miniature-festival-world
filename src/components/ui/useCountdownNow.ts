"use client";

import { useEffect, useState } from "react";
import { COUNTDOWN_HUD } from "@/config/countdownHud.config";
import { msUntilNextSecond } from "@/core/events/countdownFormat";

export interface UseCountdownNowOptions {
  /** Device clock; default Date.now. */
  readonly now?: () => number;
}

/**
 * Server-clock "now" for the countdown HUD (MFW-147, plan L17 §B.2): one timeout per second, aligned to the server
 * clock's second boundary, so the ceil-rounded parts flip exactly on the second. Paused while the tab is hidden and
 * re-read when it is shown again. DOM only: nothing here touches the 3D frame loop.
 */
export function useCountdownNow(offsetMs: number, enabled: boolean, options: UseCountdownNowOptions = {}): number {
  const now = options.now ?? Date.now;
  const [serverNowMs, setServerNowMs] = useState(() => now() + offsetMs);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      const t = now() + offsetMs;
      setServerNowMs(t);
      timer = setTimeout(tick, msUntilNextSecond(t) + COUNTDOWN_HUD.tickLateMs);
    };
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const onVisibility = () => {
      stop();
      if (document.visibilityState === "visible") tick();
    };
    if (document.visibilityState === "visible") tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // `now` is read once per effect run; a caller passing a new function each render does not restart the ticker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsetMs, enabled]);

  return serverNowMs;
}
