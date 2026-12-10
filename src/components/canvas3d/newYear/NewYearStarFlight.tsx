"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type JSX, type RefObject } from "react";
import {
  NEW_YEAR_STAR_MOTION,
  NEW_YEAR_STAR_SPARKLE_LOOK,
  NEW_YEAR_STAR_SPARKLE_MATERIAL,
  NEW_YEAR_STAR_SPARKLE_NAME,
  newYearStarTrailIntervalMs,
} from "@/config/events/newYear.flight.config";
import { EFFECT_POOL_CAPS, SPARKLE_PARTICLES_PER_BURST } from "@/config/performance.config";
import { createObjectPoolManager, type ObjectPoolManager } from "@/core/effects/objectPoolManager";
import {
  createHangMotionFrame,
  createHangMotionState,
  resetHangMotion,
  stepHangMotion,
  syncHangMotion,
  type HangMotionFrame,
  type HangMotionPhase,
  type HangMotionState,
} from "@/core/effects/treeHangMotion";
import type { InteractionMode } from "@/core/interaction";
import { nextSkySendMotionEvent } from "@/core/ritual/skySendRitual";
import { sameSkyGhost, sendMeshGhost, type SkyGhost } from "@/core/world/skySend";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { createSparkleMesh, disposeSparkleMesh, writeSparkleInstances, type SparkleMesh } from "../effects/sparkleMesh";
import type { NewYearSendGhostHandle } from "./NewYearSendGhost";

/*
 * MFW-142 (story 17-17): the star's flight on the New Year sky — it rises from the plaza to its slot with a pooled sparkle trail,
 * twinkles and sparkles on arrival, and a server move bumps it (in the zone) or grows the sky (to a new zone: useOpenSkyZone moves
 * the held zone, the sky camera follows). The MFW-108 motion machine, the `sparkle` pool kind with its per-tier caps and the sparkle
 * curves are reused, not forked. The send ghost mesh is the flying star: this component only sets its motion overlay through the
 * handle; the slot stays the one authority for where it rests. It also owns the send ritual's timing (TOUCHED_DOWN when the flight
 * ends, SETTLED when it rests on the saved slot; an attempt with nothing drawn keeps the instant timing). No frame hook of its own:
 * SkyCameraRig's one frame loop calls `tick` (through the viewport's onSceneFrame). The pools and the sparkle mesh live per canvas and
 * tier (invariant E: a send creates nothing). Reduced motion (invariant F): everything is instant, no trail, a static sparkle.
 * Every point is render-time only, never persisted (invariant A).
 */

/** One frame of the star flight: reads performance.now() → true while it still needs frames. */
export type NewYearStarFlightTick = () => boolean;

export interface NewYearStarFlightProps {
  readonly mode: InteractionMode | null;
  /** The viewport's open?.zone. */
  readonly openZone: number | null;
  /** The viewport's view.zoneCount. */
  readonly zoneCount: number;
  readonly ghostRef: RefObject<NewYearSendGhostHandle | null>;
  /** This component registers its tick here (null on unmount); the viewport's onSceneFrame calls it. */
  readonly tickRef: RefObject<NewYearStarFlightTick | null>;
  /** The scene section: the data-star-* hooks. */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

/** No stream: sendMeshGhost reads it only in WORLD_EXPLORE (this component drives RITUAL_RELEASE only). */
const NO_STREAM: Readonly<Record<number, readonly PublicCreation[]>> = Object.freeze({});

const isAnimatingPhase = (p: HangMotionPhase) => p === "flight" || p === "move" || p === "swing";

/** What the DOM hooks show (written on change only). */
interface WrittenHooks {
  phase: HangMotionPhase | null;
  moves: number;
  sparkles: number;
  trail: number;
}

interface MotionRefs {
  readonly motion: HangMotionState<SkyGhost>;
  readonly frame: HangMotionFrame<SkyGhost>;
  readonly written: WrittenHooks;
  /** Arrival sparkles played since mount. */
  played: number;
  /** Trail bursts dropped since mount. */
  trail: number;
  /** performance.now() of the last trail burst; -Infinity at the start of a flight. */
  lastTrailMs: number;
  /** The attempt whose flight the trail clock belongs to. */
  trailAttempt: number;
  /** A sparkle asked for outside a frame (an instant arrival in a commit): played on the next tick, once the mesh shows the slot. */
  pendingSparkle: boolean;
}

function createMotionRefs(): MotionRefs {
  return {
    motion: createHangMotionState<SkyGhost>(),
    frame: createHangMotionFrame<SkyGhost>(),
    written: { phase: null, moves: -1, sparkles: -1, trail: -1 },
    played: 0,
    trail: 0,
    lastTrailMs: Number.NEGATIVE_INFINITY,
    trailAttempt: -1,
    pendingSparkle: false,
  };
}

function refsOf(ref: RefObject<MotionRefs | null>): MotionRefs {
  return (ref.current ??= createMotionRefs());
}

function writeHooks(el: HTMLElement | null, r: MotionRefs): void {
  if (el === null) return;
  const w = r.written;
  const m = r.motion;
  if (w.phase !== m.phase) {
    w.phase = m.phase;
    el.dataset.starMotion = m.phase;
  }
  if (w.moves !== m.moves) {
    w.moves = m.moves;
    el.dataset.starMoves = String(m.moves);
  }
  if (w.sparkles !== r.played) {
    w.sparkles = r.played;
    el.dataset.starSparkles = String(r.played);
  }
  if (w.trail !== r.trail) {
    w.trail = r.trail;
    el.dataset.starTrail = String(r.trail);
  }
}

function clearHooks(el: HTMLElement | null, r: MotionRefs): void {
  r.written.phase = null;
  r.written.moves = -1;
  r.written.sparkles = -1;
  r.written.trail = -1;
  if (el === null) return;
  delete el.dataset.starMotion;
  delete el.dataset.starMoves;
  delete el.dataset.starSparkles;
  delete el.dataset.starTrail;
}

/** Plays one sparkle at the drawn star centre (a full pool recycles the oldest, invariant E); false when nothing is shown. */
function playSparkle(pools: ObjectPoolManager, handle: NewYearSendGhostHandle | null, nowMs: number): boolean {
  const e = pools.sparkle.acquire(nowMs);
  if (handle === null || !handle.pointInto(e.state)) {
    pools.sparkle.release(e);
    return false;
  }
  return true;
}

export function NewYearStarFlight({ mode, openZone, zoneCount, ghostRef, tickRef, sectionRef }: NewYearStarFlightProps): JSX.Element {
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const ritual = useUIStore((s) => s.ritual);
  const invalidate = useThree((s) => s.invalidate);
  const instant = reducedMotion || ritual.instant;

  const pools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[qualityTier]), [qualityTier]);
  const sparkle = useMemo<SparkleMesh>(
    () =>
      createSparkleMesh(
        EFFECT_POOL_CAPS[qualityTier].sparkle,
        SPARKLE_PARTICLES_PER_BURST[qualityTier],
        NEW_YEAR_STAR_SPARKLE_NAME,
        NEW_YEAR_STAR_SPARKLE_MATERIAL,
      ),
    [qualityTier],
  );
  const refs = useRef<MotionRefs | null>(null);

  // Tier change / unmount: dispose the mesh, release the bursts, put the star at rest, drop the hooks; the new tier re-writes them.
  useEffect(() => {
    const r = refsOf(refs);
    writeHooks(sectionRef.current, r);
    const el = sectionRef.current;
    const ghost = ghostRef; // the ghost handle at cleanup time (it can be re-created): read the ref then, on purpose
    return () => {
      disposeSparkleMesh(sparkle);
      pools.releaseAll();
      ghost.current?.setMotion(null);
      clearHooks(el, r);
    };
  }, [sparkle, pools, ghostRef, sectionRef]);

  // Ritual / slot / zone count / instant change: sync the motion, show its first frame, dispatch the next ritual event. Never per frame.
  useEffect(() => {
    const r = refsOf(refs);
    const m = r.motion;
    const handle = ghostRef.current;
    const now = performance.now();
    if (mode !== "RITUAL_RELEASE" || ritual.phase === "IDLE") {
      resetHangMotion(m);
      // A released star keeps its pending arrival sparkle (the world view shows it on its saved slot); a failed or reset ritual drops it.
      if (ritual.phase !== "RELEASED") r.pendingSparkle = false;
      handle?.setMotion(null);
      writeHooks(sectionRef.current, r);
      invalidate();
      return;
    }
    const slot = sendMeshGhost(mode, ritual, null, openZone, zoneCount, NO_STREAM);
    if (syncHangMotion(m, ritual.attempt, slot, now, instant, sameSkyGhost)) {
      // The ghost mesh may show its new slot only later in this commit: the sparkle starts on the next frame.
      r.pendingSparkle = true;
      invalidate();
    }
    if (isAnimatingPhase(m.phase)) {
      const f = stepHangMotion(m, now, NEW_YEAR_STAR_MOTION, instant, r.frame);
      handle?.setMotion(f.animating ? f : null);
      if (f.arrived) r.pendingSparkle = true;
      invalidate();
    } else {
      handle?.setMotion(null);
    }
    writeHooks(sectionRef.current, r);
    const next = nextSkySendMotionEvent(ritual, m);
    if (next !== null) useUIStore.getState().dispatchRitual(next);
  }, [mode, ritual, openZone, zoneCount, instant, ghostRef, sectionRef, invalidate]);

  // The tick the viewport's onSceneFrame calls (allocation-free).
  useLayoutEffect(() => {
    const trailIntervalMs = newYearStarTrailIntervalMs(qualityTier);
    const tick: NewYearStarFlightTick = () => {
      const nowMs = performance.now();
      const r = refsOf(refs);
      const m = r.motion;
      const handle = ghostRef.current;
      if (r.pendingSparkle) {
        r.pendingSparkle = false;
        if (playSparkle(pools, handle, nowMs)) r.played += 1;
      }
      let animating = false;
      if (isAnimatingPhase(m.phase)) {
        const f = stepHangMotion(m, nowMs, NEW_YEAR_STAR_MOTION, instant, r.frame);
        animating = f.animating;
        handle?.setMotion(animating ? f : null); // null once, on reaching rest
        if (f.arrived && playSparkle(pools, handle, nowMs)) r.played += 1;
        if (m.phase === "flight" && !instant) {
          if (r.trailAttempt !== m.attempt) {
            r.trailAttempt = m.attempt;
            r.lastTrailMs = Number.NEGATIVE_INFINITY; // a new flight: the first flight tick emits
          }
          if (nowMs - r.lastTrailMs >= trailIntervalMs) {
            r.lastTrailMs = nowMs;
            if (playSparkle(pools, handle, nowMs)) r.trail += 1;
          }
        }
      }
      writeHooks(sectionRef.current, r);
      const next = nextSkySendMotionEvent(useUIStore.getState().ritual, m);
      if (next !== null) useUIStore.getState().dispatchRitual(next);
      let active = 0;
      if (pools.sparkle.activeCount > 0 || sparkle.mesh.visible) {
        active = writeSparkleInstances(sparkle, pools.sparkle, nowMs, reducedMotion, NEW_YEAR_STAR_SPARKLE_LOOK);
      }
      return animating || active > 0;
    };
    tickRef.current = tick;
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [tickRef, ghostRef, sectionRef, pools, sparkle, instant, reducedMotion, qualityTier]);

  return <primitive object={sparkle.mesh} />;
}
