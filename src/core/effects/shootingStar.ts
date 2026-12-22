import { createShootingStarPath, hitsShootingStar, type ShootingStarPath } from "./shootingStarPath";

/*
 * MFW-176 (backlog 17.36): the life of one shooting star. It crosses and burns out; a tap catches it (it stays where it is until the wish
 * is found), and a closed gate sends it away. Pure; times are ms on the caller's clock; stepping allocates nothing.
 */

export type ShootingStarPhase = "idle" | "crossing" | "caught" | "leaving";

export interface ShootingStarState {
  phase: ShootingStarPhase;
  readonly path: ShootingStarPath;
  /** Start of the phase. */
  sinceMs: number;
  /** Where the head is on the way (0..1), and the far end of the tail behind it. */
  headU: number;
  tailU: number;
  /** 0..1. */
  glow: number;
  scale: number;
  /** `glow` and `headU - tailU` when the phase began. */
  fromGlow: number;
  fromTail: number;
}

export interface ShootingStarMotion {
  readonly crossMs: number;
  readonly tailMs: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly dismissMs: number;
  readonly catchMs: number;
  readonly caughtScale: number;
}

export const createShootingStar = (): ShootingStarState => ({
  phase: "idle",
  path: createShootingStarPath(),
  sinceMs: 0,
  headU: 0,
  tailU: 0,
  glow: 0,
  scale: 1,
  fromGlow: 0,
  fromTail: 0,
});

const share = (x: number) => Math.min(1, Math.max(0, x));
/** 1 - (1 - x)^3 */
const easeOut = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);

function enter(s: ShootingStarState, phase: ShootingStarPhase, nowMs: number): void {
  s.phase = phase;
  s.sinceMs = nowMs;
  s.fromGlow = s.glow;
  s.fromTail = s.headU - s.tailU;
}

/** Sets off on `s.path`. */
export function startShootingStar(s: ShootingStarState, nowMs: number): void {
  s.headU = 0;
  s.tailU = 0;
  s.glow = 0;
  s.scale = 1;
  enter(s, "crossing", nowMs);
}

/** A tap: only a crossing star can be caught. */
export function catchShootingStar(s: ShootingStarState, nowMs: number): void {
  if (s.phase === "crossing") enter(s, "caught", nowMs);
}

/** Fades out from wherever it is. */
export function dismissShootingStar(s: ShootingStarState, nowMs: number): void {
  if (s.phase === "crossing" || s.phase === "caught") enter(s, "leaving", nowMs);
}

export function clearShootingStar(s: ShootingStarState): void {
  s.phase = "idle";
  s.glow = 0;
}

/** One frame. `waiting`: the wish of a caught star is still being looked for. Returns true while it needs another frame. */
export function stepShootingStar(s: ShootingStarState, nowMs: number, waiting: boolean, m: ShootingStarMotion): boolean {
  const age = Math.max(0, nowMs - s.sinceMs);
  switch (s.phase) {
    case "idle":
      return false;
    case "crossing": {
      const u = age / m.crossMs;
      if (u >= 1) {
        clearShootingStar(s);
        return false;
      }
      s.headU = u;
      s.tailU = Math.max(0, u - m.tailMs / m.crossMs);
      s.glow = share(u / m.fadeIn) * share((1 - u) / m.fadeOut);
      return true;
    }
    case "caught": {
      const k = easeOut(share(age / m.catchMs));
      s.tailU = s.headU - s.fromTail * (1 - k);
      s.glow = s.fromGlow + (1 - s.fromGlow) * k;
      s.scale = 1 + (m.caughtScale - 1) * k;
      if (age < m.catchMs) return true;
      if (waiting) return false; // it stands still; the caller asks for a frame when the search ends
      enter(s, "leaving", nowMs);
      return true;
    }
    case "leaving": {
      const k = share(age / m.dismissMs);
      if (k >= 1) {
        clearShootingStar(s);
        return false;
      }
      s.tailU = s.headU - s.fromTail * (1 - k);
      s.glow = s.fromGlow * (1 - k);
      return true;
    }
  }
}

/** Does a tap at (x, y) reach the star as it is at `nowMs`? Only while it crosses. */
export function tapsShootingStar(
  s: Readonly<ShootingStarState>,
  nowMs: number,
  x: number,
  y: number,
  tap: { readonly radius: number; readonly trailMs: number },
  m: ShootingStarMotion,
): boolean {
  if (s.phase !== "crossing") return false;
  const u = (nowMs - s.sinceMs) / m.crossMs;
  if (!(u >= 0 && u < 1)) return false;
  return hitsShootingStar(s.path, Math.max(0, u - tap.trailMs / m.crossMs), u, x, y, tap.radius);
}
