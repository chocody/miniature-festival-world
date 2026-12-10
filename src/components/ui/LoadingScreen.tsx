"use client";

import { useEffect, useState, type JSX } from "react";
import { LOADING_SCREEN_TIMINGS } from "@/config/loadingScreen.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useEventCopy } from "./EventCopyContext";
import { FindMyIcon } from "./hudIcons";
import { useSceneLoadingGate, type SceneLoadingGateInput } from "./useSceneLoadingGate";

export type LoadingScreenPhase = "shown" | "leaving";

export const LOADING_SCREEN_CLASSES = Object.freeze({
  root: "fixed inset-0 z-30 flex flex-col items-center justify-center bg-stage px-4 text-ink",
  leaving: "pointer-events-none opacity-0",
  fade: "transition-opacity",
  icon: "h-16 w-16",
  pulse: "animate-pulse",
  status: "text-body text-ink-muted",
  greeting:
    "absolute inset-x-4 bottom-[max(2.5rem,env(safe-area-inset-bottom))] mx-auto max-w-md text-center text-title font-semibold text-clay",
});

export interface LoadingScreenViewProps {
  readonly phase: LoadingScreenPhase;
  readonly reducedMotion: boolean;
}

/** The screen itself (MFW-162): the event's icon, a status line and the greetings rotating below. Blocks taps while shown. */
export function LoadingScreenView({ phase, reducedMotion }: LoadingScreenViewProps): JSX.Element {
  const copy = useEventCopy();
  const greetings = copy.loading.greetings;
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (greetings.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % greetings.length), LOADING_SCREEN_TIMINGS.greetingRotateMs);
    return () => clearInterval(timer);
  }, [greetings.length]);
  const c = LOADING_SCREEN_CLASSES;
  const leaving = phase === "leaving";
  return (
    <div
      data-testid="loading-screen"
      data-loading-phase={phase}
      aria-busy={leaving ? undefined : "true"}
      className={[c.root, leaving ? c.leaving : "", reducedMotion ? "" : c.fade].filter(Boolean).join(" ")}
      style={reducedMotion ? undefined : { transitionDuration: `${LOADING_SCREEN_TIMINGS.fadeMs}ms` }}
    >
      <div className="flex flex-col items-center gap-4">
        <FindMyIcon icon={copy.findMyIcon} className={reducedMotion ? c.icon : `${c.icon} ${c.pulse}`} />
        <p role="status" className={c.status}>
          {copy.loading.status}
        </p>
      </div>
      <p data-testid="loading-greeting" className={c.greeting}>
        {greetings[index % greetings.length]}
      </p>
    </div>
  );
}

/**
 * Shown from the first paint until `useSceneLoadingGate` says done, then fades out (`fadeMs`; an instant cut under reduced
 * motion) and unmounts for the rest of the session.
 */
export function LoadingScreen(props: SceneLoadingGateInput): JSX.Element | null {
  const done = useSceneLoadingGate(props);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!done || reducedMotion) return;
    const timer = setTimeout(() => setGone(true), LOADING_SCREEN_TIMINGS.fadeMs);
    return () => clearTimeout(timer);
  }, [done, reducedMotion]);
  if (gone || (done && reducedMotion)) return null;
  return <LoadingScreenView phase={done ? "leaving" : "shown"} reducedMotion={reducedMotion} />;
}
