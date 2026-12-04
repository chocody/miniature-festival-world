"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type JSX, type RefObject } from "react";
import { CHRISTMAS_HANG_MOTION, CHRISTMAS_HANG_SPARKLE_LOOK } from "@/config/events/christmas.hang.config";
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
import { nextTreeHangMotionEvent } from "@/core/ritual/treeHangRitual";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import type { ChristmasHangMeshHandle } from "./ChristmasHangMesh";
import { createHangSparkleMesh, disposeHangSparkleMesh, writeHangSparkleInstances, type HangSparkleMesh } from "./hangSparkleMesh";
import { hangMeshSlot } from "./useTreeHang";

/*
 * MFW-108 (hang flight): the hang flight, swing, server move and arrival sparkle of the visitor's ornament, and the hang ritual's
 * timing (TOUCHED_DOWN when the flight ends, SETTLED when it rests on the saved slot; an attempt with nothing drawn keeps the
 * instant timing). hangMeshSlot stays the one authority for the drawn slot: the motion only adds an offset, a swing and a move blend
 * through the hang mesh handle. No useFrame: TreeCameraRig's one useFrame calls `tick` through `tickRef`. The pools and the sparkle
 * mesh live per canvas and tier (invariant E: a hang creates nothing). Reduced motion (invariant F): everything is instant, no swing,
 * a static sparkle. Every point is render-time only, never persisted (invariant A).
 */

/** One frame of the hang motion: performance.now() → true while it still needs frames. */
export type HangFrameTick = (nowMs: number) => boolean;

export interface ChristmasHangMotionProps {
  readonly mode: InteractionMode | null;
  readonly bandCount: number;
  readonly meshRef: RefObject<ChristmasHangMeshHandle | null>;
  /** This component registers its tick here (null on unmount); TreeCameraRig calls it from its one useFrame. */
  readonly tickRef: RefObject<HangFrameTick | null>;
  /** The scene section: the data-hang-motion / -moves / -sparkles hooks. */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

/** No stream: hangMeshSlot reads it only in WORLD_EXPLORE (this component draws RITUAL_RELEASE only). */
const NO_STREAM: Readonly<Record<number, readonly PublicCreation[]>> = Object.freeze({});

const isAnimatingPhase = (p: HangMotionPhase) => p === "flight" || p === "move" || p === "swing";

/** What the DOM hooks show (written on change only). */
interface WrittenHooks {
  phase: HangMotionPhase | null;
  moves: number;
  sparkles: number;
}

interface MotionRefs {
  readonly motion: HangMotionState;
  readonly frame: HangMotionFrame;
  readonly written: WrittenHooks;
  /** Sparkles played since mount. */
  played: number;
  /** A sparkle asked for outside a frame (an instant arrival in a commit): played on the next tick, once the mesh shows the slot. */
  pendingSparkle: boolean;
}

function createMotionRefs(): MotionRefs {
  return {
    motion: createHangMotionState(),
    frame: createHangMotionFrame(),
    written: { phase: null, moves: -1, sparkles: -1 },
    played: 0,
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
    el.dataset.hangMotion = m.phase;
  }
  if (w.moves !== m.moves) {
    w.moves = m.moves;
    el.dataset.hangMoves = String(m.moves);
  }
  if (w.sparkles !== r.played) {
    w.sparkles = r.played;
    el.dataset.hangSparkles = String(r.played);
  }
}

function clearHooks(el: HTMLElement | null, r: MotionRefs): void {
  r.written.phase = null;
  r.written.moves = -1;
  r.written.sparkles = -1;
  if (el === null) return;
  delete el.dataset.hangMotion;
  delete el.dataset.hangMoves;
  delete el.dataset.hangSparkles;
}

/** Plays one sparkle at the shown slot's hook point (a full pool recycles the oldest, invariant E); false when nothing is shown. */
function playSparkle(r: MotionRefs, pools: ObjectPoolManager, handle: ChristmasHangMeshHandle | null, nowMs: number): boolean {
  const e = pools.sparkle.acquire(nowMs);
  if (handle === null || !handle.slotPointInto(e.state)) {
    pools.sparkle.release(e);
    return false;
  }
  r.played += 1;
  return true;
}

export function ChristmasHangMotion({ mode, bandCount, meshRef, tickRef, sectionRef }: ChristmasHangMotionProps): JSX.Element {
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const ritual = useUIStore((s) => s.ritual);
  const invalidate = useThree((s) => s.invalidate);
  const instant = reducedMotion || ritual.instant;

  const pools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[qualityTier]), [qualityTier]);
  const sparkle = useMemo<HangSparkleMesh>(
    () => createHangSparkleMesh(EFFECT_POOL_CAPS[qualityTier].sparkle, SPARKLE_PARTICLES_PER_BURST[qualityTier]),
    [qualityTier],
  );
  const refs = useRef<MotionRefs | null>(null);

  // Tier change / unmount: dispose the mesh, release the bursts, put the ornament at rest, drop the hooks; the new tier re-writes them.
  useEffect(() => {
    const r = refsOf(refs);
    writeHooks(sectionRef.current, r);
    const el = sectionRef.current;
    const mesh = meshRef; // the hang mesh handle at cleanup time (it can be re-created): read the ref then, on purpose
    return () => {
      disposeHangSparkleMesh(sparkle);
      pools.releaseAll();
      mesh.current?.setMotion(null);
      clearHooks(el, r);
    };
  }, [sparkle, pools, meshRef, sectionRef]);

  // Ritual / slot / N / instant change: sync the motion, show its first frame, dispatch the next ritual event. Never per frame.
  useEffect(() => {
    const r = refsOf(refs);
    const m = r.motion;
    const handle = meshRef.current;
    const now = performance.now();
    if (mode !== "RITUAL_RELEASE" || ritual.phase === "IDLE") {
      resetHangMotion(m);
      // A released ornament keeps its pending arrival sparkle (the world view shows it on its saved slot); a failed or reset ritual drops it.
      if (ritual.phase !== "RELEASED") r.pendingSparkle = false;
      handle?.setMotion(null);
      writeHooks(sectionRef.current, r);
      invalidate();
      return;
    }
    const slot = hangMeshSlot(mode, ritual, null, bandCount, NO_STREAM);
    if (syncHangMotion(m, ritual.attempt, slot, now, instant)) {
      // The hang mesh may show its new slot only later in this commit: the sparkle starts on the next frame.
      r.pendingSparkle = true;
      invalidate();
    }
    if (isAnimatingPhase(m.phase)) {
      const f = stepHangMotion(m, now, CHRISTMAS_HANG_MOTION, instant, r.frame);
      handle?.setMotion(f.animating ? f : null);
      if (f.arrived) r.pendingSparkle = true;
      invalidate();
    } else {
      handle?.setMotion(null);
    }
    writeHooks(sectionRef.current, r);
    const next = nextTreeHangMotionEvent(ritual, m);
    if (next !== null) useUIStore.getState().dispatchRitual(next);
  }, [mode, ritual, bandCount, instant, meshRef, sectionRef, invalidate]);

  // The tick TreeCameraRig's useFrame calls (allocation-free).
  useLayoutEffect(() => {
    const tick: HangFrameTick = (nowMs) => {
      const r = refsOf(refs);
      const m = r.motion;
      const handle = meshRef.current;
      if (r.pendingSparkle) {
        r.pendingSparkle = false;
        playSparkle(r, pools, handle, nowMs);
      }
      let animating = false;
      if (isAnimatingPhase(m.phase)) {
        const f = stepHangMotion(m, nowMs, CHRISTMAS_HANG_MOTION, instant, r.frame);
        animating = f.animating;
        handle?.setMotion(animating ? f : null); // null once, on reaching rest
        if (f.arrived) playSparkle(r, pools, handle, nowMs);
      }
      writeHooks(sectionRef.current, r);
      const next = nextTreeHangMotionEvent(useUIStore.getState().ritual, m);
      if (next !== null) useUIStore.getState().dispatchRitual(next);
      let active = 0;
      if (pools.sparkle.activeCount > 0 || sparkle.mesh.visible) {
        active = writeHangSparkleInstances(sparkle, pools.sparkle, nowMs, reducedMotion, CHRISTMAS_HANG_SPARKLE_LOOK);
      }
      return animating || active > 0;
    };
    tickRef.current = tick;
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [tickRef, meshRef, sectionRef, pools, sparkle, instant, reducedMotion]);

  return <primitive object={sparkle.mesh} />;
}
