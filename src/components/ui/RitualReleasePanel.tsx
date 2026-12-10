"use client";

import { RELEASE_SCENE_WATCHDOG_MS } from "@/config/ritual.config";
import type { SkySlot, TreeSlot } from "@/core/ritual/ritualStateMachine";
import { getReleaseCreation, type ReleaseCreation } from "@/services/api/releaseCreation";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useEffect, useState } from "react";
import { HANG_GHOST_WAIT_MS } from "@/config/events/christmas.hang.config";
import { useWorldStore } from "@/store/useWorldStore";
import { PRIMARY_ACTION_PROPS, UI_CLASSES } from "./uiClasses";
import { useEventCopy } from "./EventCopyContext";
import { useRetryCooldown } from "./useRetryCooldown";

export interface RitualReleasePanelProps {
  /** True when a 3D scene animates the ritual (FlowRoot's show3D). False → completes without animation. */
  readonly animateInScene: boolean;
  /** Injected in tests; default getReleaseCreation(). */
  readonly releaser?: Pick<ReleaseCreation, "release">;
  /**
   * MFW-107: the tree's hang ghost. When given, the button hangs at the ghost and stays disabled until `hangCandidateReady`; when
   * absent (no tree scene, e.g. no WebGL) the button releases with the event's default candidate (`{ kind: "pier" }`).
   */
  readonly getHangCandidate?: () => TreeSlot | null;
  /**
   * MFW-107: a hang ghost exists (default false: with a getter, the button waits for the scene's ghost). Recovery: after
   * HANG_GHOST_WAIT_MS without a ghost, or at once on a zone load error, the button falls back to `{ kind: "pier" }` (the server places it).
   */
  readonly hangCandidateReady?: boolean;
  /**
   * MFW-141: the sky's send ghost. When given, the button sends at the ghost (`{ kind: "send" }`) and waits for `sendCandidateReady`,
   * with the same bounded wait / zone-error recovery to `{ kind: "pier" }` as the hang ghost.
   */
  readonly getSendCandidate?: () => SkySlot | null;
  /** MFW-141: a send ghost exists (default false). */
  readonly sendCandidateReady?: boolean;
}

/** The release button and status line of RITUAL_RELEASE (MFW-23). Works without any scene. */
export function RitualReleasePanel({
  animateInScene,
  releaser,
  getHangCandidate,
  hangCandidateReady = false,
  getSendCandidate,
  sendCandidateReady = false,
}: RitualReleasePanelProps) {
  const COPY = useEventCopy().ritual;
  const ritual = useUIStore((s) => s.ritual);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const waiting = useRetryCooldown(ritual.phase === "IDLE" ? ritual.retryAtMs : null); // 429 Retry-After (MFW-121)
  const zoneStatus = useWorldStore((s) => s.zoneStatus);
  // MFW-107 recovery: the tree's button never stays dead — a bounded wait for the ghost, then the default (server-placed) release.
  const awaitingGhost =
    (getHangCandidate !== undefined && !hangCandidateReady) || (getSendCandidate !== undefined && !sendCandidateReady); // MFW-141
  const [ghostWaitOver, setGhostWaitOver] = useState(false);
  useEffect(() => {
    if (!awaitingGhost) return;
    const timer = setTimeout(() => setGhostWaitOver(true), HANG_GHOST_WAIT_MS);
    return () => clearTimeout(timer);
  }, [awaitingGhost]);
  const hangFallback = awaitingGhost && (ghostWaitOver || zoneStatus === "error");

  useEffect(() => {
    if (!animateInScene) useUIStore.getState().dispatchRitual({ type: "SKIP_ANIMATION" });
  }, [animateInScene, ritual.instant, ritual.phase]);

  // Watchdog: saved but the scene never finished the animation → skip it so the flow reaches the world.
  const waitingForScene = ritual.phase === "RELEASING" && ritual.saved !== null;
  useEffect(() => {
    if (!waitingForScene) return;
    const timer = setTimeout(
      () => useUIStore.getState().dispatchRitual({ type: "SKIP_ANIMATION" }),
      RELEASE_SCENE_WATCHDOG_MS,
    );
    return () => clearTimeout(timer);
  }, [waitingForScene, ritual.attempt]);

  const status =
    ritual.phase === "RELEASING"
      ? COPY.releasing
      : ritual.phase === "IDLE" && ritual.error
        ? COPY.errors[ritual.error.kind]
        : ritual.phase === "IDLE" && ritual.hint
          ? COPY.dropOnWater
          : "";

  // `md:w-auto` must not touch a `${...}` in the source: Tailwind's scanner would not extract it.
  return (
    <section
      aria-label={COPY.panelLabel}
      data-testid="ritual-release-panel"
      className="flex w-full flex-col items-stretch gap-3 md:items-start"
    >
      <p className={UI_CLASSES.caption}>{COPY.hint}</p>
      <button
        {...PRIMARY_ACTION_PROPS}
        type="button"
        disabled={ritual.phase !== "IDLE" || waiting || (awaitingGhost && !hangFallback)}
        onClick={() => {
          const r = releaser ?? getReleaseCreation();
          if (getSendCandidate !== undefined) {
            // MFW-141: send at the sky ghost; the same recovery as the hang ghost.
            const sendSlot = getSendCandidate();
            if (sendSlot !== null) void r.release({ kind: "send", candidate: sendSlot });
            else if (hangFallback) void r.release({ kind: "pier" });
            return;
          }
          if (getHangCandidate === undefined) {
            void r.release({ kind: "pier" });
            return;
          }
          const slot = getHangCandidate();
          if (slot !== null) void r.release({ kind: "hang", candidate: slot });
          else if (hangFallback) void r.release({ kind: "pier" }); // recovery: the server places the ornament
          // else: no ghost yet and still waiting — nothing (the button is disabled)
        }}
        className={`${UI_CLASSES.primaryButton} w-full ${reducedMotion ? "" : "transition-colors "}md:w-auto`}
      >
        {COPY.releaseButton}
      </button>
      <p role="status" aria-live="polite" data-testid="ritual-status" className="min-h-6 text-body text-ink">
        {status}
      </p>
    </section>
  );
}
