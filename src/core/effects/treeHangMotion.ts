import { RELEASE_SPOT_MATCH_EPSILON } from "@/config/ritual.config";
import type { TreeSlot } from "@/core/ritual/ritualStateMachine";

/*
 * MFW-108 (backlog 16.22): the hang motion of the visitor's ornament — it flies in to its slot, swings briefly and settles; a server
 * move bumps it from the landing to the final slot with a small hop. Pure, three-free, no React. The state holds parametric slots
 * only; every offset is render-time only and never persisted (invariants A, B). `instant` (reduced motion or an instant ritual,
 * invariant F) skips every motion: the ornament is at rest on its slot at once.
 */

export const HANG_MOTION_PHASES = ["idle", "flight", "move", "swing", "rest"] as const;
export type HangMotionPhase = (typeof HANG_MOTION_PHASES)[number];

export interface HangMotionConfig {
  readonly flight: Readonly<{ durationMs: number; outward: number; lift: number }>;
  readonly move: Readonly<{ durationMs: number; hopHeight: number }>;
  readonly swing: Readonly<{ amplitudeRad: number; periodMs: number; decayMs: number; durationMs: number }>;
}

export interface HangMotionState {
  phase: HangMotionPhase;
  /** The ritual attempt the motion belongs to (-1 before the first). */
  attempt: number;
  phaseStartMs: number;
  /** The slot the ornament flies to / rests on. */
  slot: TreeSlot | null;
  /** During a move: the slot it leaves. */
  from: TreeSlot | null;
  /** A server move that arrived during the flight: applied when the flight ends. */
  next: TreeSlot | null;
  /** The ornament reached the tree (the flight ended, or instant). */
  touchedDown: boolean;
  /** Server moves shown for this attempt. */
  moves: number;
}

/** One frame of the motion: the pose overlay on the drawn slot. */
export interface HangMotionFrame {
  /** During a move: the slot it leaves (blend 0 = there). */
  from: TreeSlot | null;
  blend: number;
  /** Offset along the slot's outward normal (world units). */
  out: number;
  /** Vertical offset (world units). */
  up: number;
  /** Swing about the outward normal through the hook (radians). */
  swingRad: number;
  /** True on the one step the ornament arrives at its final slot (the flight or the move ended). */
  arrived: boolean;
  animating: boolean;
}

export function createHangMotionState(): HangMotionState {
  return { phase: "idle", attempt: -1, phaseStartMs: 0, slot: null, from: null, next: null, touchedDown: false, moves: 0 };
}

export function createHangMotionFrame(): HangMotionFrame {
  return { from: null, blend: 1, out: 0, up: 0, swingRad: 0, arrived: false, animating: false };
}

/** Back to idle without a slot; the attempt is kept (a later sync of the same attempt is not a new flight). */
export function resetHangMotion(m: HangMotionState): void {
  m.phase = "idle";
  m.slot = null;
  m.from = null;
  m.next = null;
  m.touchedDown = false;
  m.moves = 0;
}

/** Same tier and angle / height within RELEASE_SPOT_MATCH_EPSILON; null never matches. */
export function sameTreeSlot(a: TreeSlot | null, b: TreeSlot | null): boolean {
  if (a === null || b === null) return false;
  if (a === b) return true;
  return (
    a.tierId === b.tierId &&
    Math.abs(a.angleDeg - b.angleDeg) <= RELEASE_SPOT_MATCH_EPSILON &&
    Math.abs(a.heightRatio - b.heightRatio) <= RELEASE_SPOT_MATCH_EPSILON
  );
}

function restAt(m: HangMotionState, slot: TreeSlot | null): void {
  m.slot = slot;
  m.from = null;
  m.next = null;
  m.phase = "rest";
  m.touchedDown = true;
}

function startMove(m: HangMotionState, to: TreeSlot, nowMs: number): void {
  m.from = m.slot;
  m.slot = to;
  m.next = null;
  m.phase = "move";
  m.phaseStartMs = nowMs;
  m.moves += 1;
}

/**
 * On a ritual / slot change only (never per frame). Returns true when the ornament arrived at once (instant): the caller plays the
 * sparkle. A new attempt starts the flight; another slot of the same attempt is a server move.
 */
export function syncHangMotion(m: HangMotionState, attempt: number, slot: TreeSlot | null, nowMs: number, instant: boolean): boolean {
  if (slot === null) return false;
  if (attempt !== m.attempt) {
    resetHangMotion(m);
    m.attempt = attempt;
    m.slot = slot;
    if (instant) {
      restAt(m, slot);
      return true;
    }
    m.phase = "flight";
    m.phaseStartMs = nowMs;
    return false;
  }
  if (sameTreeSlot(slot, m.slot)) return false;
  if (instant) {
    restAt(m, slot);
    return true;
  }
  if (m.phase === "flight") {
    m.next = slot;
    return false;
  }
  startMove(m, slot, nowMs);
  return false;
}

function writeRest(out: HangMotionFrame): void {
  out.from = null;
  out.blend = 1;
  out.out = 0;
  out.up = 0;
  out.swingRad = 0;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** One frame of the motion into `out` (returned); advances the phase. No allocation. */
export function stepHangMotion(
  m: HangMotionState,
  nowMs: number,
  cfg: HangMotionConfig,
  instant: boolean,
  out: HangMotionFrame,
): HangMotionFrame {
  out.arrived = false;
  const age = nowMs - m.phaseStartMs;
  if (instant && (m.phase === "flight" || m.phase === "move" || m.phase === "swing")) {
    restAt(m, m.next ?? m.slot);
  }
  switch (m.phase) {
    case "idle":
    case "rest":
      writeRest(out);
      break;
    case "flight": {
      const u = clamp01(age / cfg.flight.durationMs);
      const k = 1 - u;
      const e = 1 - k * k * k;
      // A move saved during the flight (`next`): the drawn slot is already the new one, so the flight stays on the landing
      // (from = the landing, blend 0) until the move starts — no jump mid-flight.
      out.from = m.next !== null ? m.slot : null;
      out.blend = m.next !== null ? 0 : 1;
      out.out = cfg.flight.outward * (1 - e);
      out.up = cfg.flight.lift * (1 - e);
      out.swingRad = 0;
      if (u >= 1) {
        m.touchedDown = true;
        if (m.next !== null) {
          startMove(m, m.next, nowMs);
        } else {
          m.phase = "swing";
          m.phaseStartMs = nowMs;
          out.arrived = true;
        }
      }
      break;
    }
    case "move": {
      const u = clamp01(age / cfg.move.durationMs);
      out.from = m.from;
      out.blend = u * u * (3 - 2 * u);
      out.out = 0;
      out.up = cfg.move.hopHeight * Math.sin(Math.PI * u);
      out.swingRad = 0;
      if (u >= 1) {
        m.phase = "swing";
        m.phaseStartMs = nowMs;
        m.from = null;
        out.from = null;
        out.arrived = true;
      }
      break;
    }
    case "swing": {
      if (age >= cfg.swing.durationMs) {
        m.phase = "rest";
        writeRest(out);
        break;
      }
      const s = cfg.swing;
      out.from = null;
      out.blend = 1;
      out.out = 0;
      out.up = 0;
      out.swingRad = s.amplitudeRad * Math.exp(-age / s.decayMs) * Math.sin((2 * Math.PI * age) / s.periodMs);
      break;
    }
  }
  out.animating = m.phase === "flight" || m.phase === "move" || m.phase === "swing";
  return out;
}
