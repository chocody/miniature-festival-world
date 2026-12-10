"use client";

import { useEffect, useRef, useState } from "react";
import { syncServerClockOffset } from "@/services/api/serverTimeClient";

export interface ServerClockState {
  readonly offsetMs: number;
  readonly synced: boolean;
}

export interface UseServerClockOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

/**
 * Server − device clock offset (MFW-146). 0 until the first successful sync; a failed re-sync keeps the last good
 * offset. Re-syncs when the tab becomes visible. Options are read once at mount.
 */
export function useServerClock(options: UseServerClockOptions = {}): ServerClockState {
  const [state, setState] = useState<ServerClockState>({ offsetMs: 0, synced: false });
  const optionsRef = useRef(options);

  useEffect(() => {
    let current: AbortController | null = null;
    let unmounted = false;
    const start = () => {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      void syncServerClockOffset({ ...optionsRef.current, signal: controller.signal }).then((offsetMs) => {
        if (unmounted || controller.signal.aborted || offsetMs === null) return;
        setState({ offsetMs, synced: true });
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unmounted = true;
      document.removeEventListener("visibilitychange", onVisibility);
      current?.abort();
    };
  }, []);

  return state;
}
