"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { isAnyDesignGlbLoading, subscribeAnyDesignGlbLoads } from "@/components/models/designGlbLoader";
import { LOADING_SCREEN_TIMINGS } from "@/config/loadingScreen.config";

export interface SceneLoadingGateInput {
  /** The device profiler has decided the tier (and whether WebGL exists). */
  readonly profiled: boolean;
  readonly webglAvailable: boolean;
  /** The lazy 3D scene chunk has mounted. */
  readonly sceneMounted: boolean;
}

const serverLoading = () => false;

/**
 * Whether the loading screen is done (MFW-162). Done, and latched for the session, at the first of:
 * - no WebGL once profiled (the no-WebGL notice shows instead of a scene);
 * - profiled, the scene mounted and no model file downloading for `quietMs` (any loader instance: krathong, ornament, prop,
 *   star — the canvas requests its files in its first frames, so the quiet window waits for them);
 * - `maxMs` after mount, whatever is still downloading.
 */
export function useSceneLoadingGate({ profiled, webglAvailable, sceneMounted }: SceneLoadingGateInput): boolean {
  const [settled, setSettled] = useState(false);
  const anyLoading = useSyncExternalStore(subscribeAnyDesignGlbLoads, isAnyDesignGlbLoading, serverLoading);

  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), LOADING_SCREEN_TIMINGS.maxMs);
    return () => clearTimeout(timer);
  }, [settled]);

  const waiting = !profiled || !sceneMounted || anyLoading;
  useEffect(() => {
    if (settled || waiting) return;
    const timer = setTimeout(() => setSettled(true), LOADING_SCREEN_TIMINGS.quietMs);
    return () => clearTimeout(timer);
  }, [settled, waiting]);

  return settled || (profiled && !webglAvailable);
}
