/*
 * MFW-149: confetti, a generic pooled effect kind (the New Year "2027" sculpture uses it first). Pure: no three, no React. Every
 * frame is render-time only, derived from the burst's age and a deterministic seed per piece; never persisted or sent (invariant A).
 */

/** The confetti parameters writeConfettiPieceAt reads (the look lives in the event config, e.g. NEW_YEAR_CONFETTI_LOOK). */
export type ConfettiLook = Readonly<{
  durationMs: number;
  startStaggerMs: number;
  dropHeight: number;
  fallDistance: number;
  spreadX: number;
  spreadZ: number;
  pieceSize: number;
  swayAmplitude: number;
  swayPeriodMs: number;
  spinPeriodMs: number;
  shrinkShare: number;
  reducedMotionHoldMs: number;
}>;

/** Seeds per piece: sx, sz, delay, phase, each in [0, 1). */
export const CONFETTI_SEED_STRIDE = 4;

/**
 * Technical: the steps of the low-discrepancy sequence frac(k · step) per seed (golden ratio, plastic number, and two more irrational
 * steps). Deterministic: no Math.random.
 */
export const CONFETTI_SEED_STEPS = Object.freeze([0.6180339887498949, 0.7548776662466927, 0.5698402909980532, 0.41421356237309515] as const);

/** One piece's offset from the burst origin, its rotation and its size (0 = not drawn). */
export interface ConfettiPieceFrame {
  dx: number;
  dy: number;
  dz: number;
  spinRad: number;
  yawRad: number;
  size: number;
  done: boolean;
}

const TAU = 2 * Math.PI;

export function createConfettiPieceFrame(): ConfettiPieceFrame {
  return { dx: 0, dy: 0, dz: 0, spinRad: 0, yawRad: 0, size: 0, done: true };
}

/** A burst's life: the static hold under reduced motion, else the full fall. */
export function confettiDurationMs(look: ConfettiLook, reducedMotion: boolean): number {
  return reducedMotion ? look.reducedMotionHoldMs : look.durationMs;
}

const frac = (v: number): number => v - Math.floor(v);

/** Writes CONFETTI_SEED_STRIDE seeds per piece into `out` (k = i + 1: frac(k · step)). RangeError on a bad count or a short array. */
export function confettiSeedsInto(count: number, out: Float32Array): Float32Array {
  if (!Number.isInteger(count) || count < 0) throw new RangeError("confetti piece count must be a non-negative integer");
  if (out.length < CONFETTI_SEED_STRIDE * count) throw new RangeError("confetti seed array is too short");
  for (let i = 0; i < count; i++) {
    const k = i + 1;
    const o = CONFETTI_SEED_STRIDE * i;
    out[o] = frac(k * CONFETTI_SEED_STEPS[0]);
    out[o + 1] = frac(k * CONFETTI_SEED_STEPS[1]);
    out[o + 2] = frac(k * CONFETTI_SEED_STEPS[2]);
    out[o + 3] = frac(k * CONFETTI_SEED_STEPS[3]);
  }
  return out;
}

function writeDone(out: ConfettiPieceFrame): ConfettiPieceFrame {
  out.dx = 0;
  out.dy = 0;
  out.dz = 0;
  out.spinRad = 0;
  out.yawRad = 0;
  out.size = 0;
  out.done = true;
  return out;
}

/**
 * Piece `piece` of a burst at `ageMs`. Reduced motion: a static scatter (the same frame at every age) held reducedMotionHoldMs. Else
 * the piece starts after delay · startStaggerMs, falls fallDistance from dropHeight over (durationMs − startStaggerMs), sways
 * sideways, spins, and shrinks to 0 over the last shrinkShare of its fall. Allocation-free.
 */
export function writeConfettiPieceAt(
  ageMs: number,
  reducedMotion: boolean,
  look: ConfettiLook,
  seeds: Float32Array,
  piece: number,
  out: ConfettiPieceFrame,
): ConfettiPieceFrame {
  const o = CONFETTI_SEED_STRIDE * piece;
  const sx = seeds[o];
  const sz = seeds[o + 1];
  const delay = seeds[o + 2];
  const phase = seeds[o + 3];
  if (reducedMotion) {
    if (!(ageMs >= 0) || ageMs >= look.reducedMotionHoldMs) return writeDone(out);
    out.dx = (2 * sx - 1) * look.spreadX;
    out.dy = look.dropHeight - look.fallDistance / 2;
    out.dz = (2 * sz - 1) * look.spreadZ;
    out.spinRad = TAU * phase;
    out.yawRad = TAU * phase;
    out.size = look.pieceSize;
    out.done = false;
    return out;
  }
  if (ageMs >= look.durationMs) return writeDone(out);
  const life = look.durationMs - look.startStaggerMs;
  const local = ageMs - delay * look.startStaggerMs;
  if (!(local >= 0)) {
    out.dx = 0;
    out.dy = 0;
    out.dz = 0;
    out.spinRad = 0;
    out.yawRad = 0;
    out.size = 0;
    out.done = false; // not started yet
    return out;
  }
  const u = Math.min(1, local / life);
  out.dx = (2 * sx - 1) * look.spreadX + look.swayAmplitude * Math.sin(TAU * (local / look.swayPeriodMs + phase));
  out.dy = look.dropHeight - look.fallDistance * u;
  out.dz = (2 * sz - 1) * look.spreadZ;
  out.spinRad = TAU * (local / look.spinPeriodMs + phase);
  out.yawRad = TAU * phase;
  out.size = look.pieceSize * Math.min(1, (1 - u) / look.shrinkShare);
  out.done = false;
  return out;
}
