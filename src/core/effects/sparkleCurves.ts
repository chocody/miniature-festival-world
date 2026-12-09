/*
 * MFW-108 (backlog 16.22): the arrival sparkle — a small burst of particles that flies out from one point and shrinks away. Generic
 * (17.17 reuses it); pure, three-free, no React. Offsets are render-time only, never persisted (invariant A). Reduced motion
 * (invariant F): a static burst held for `reducedMotionHoldMs`, no motion.
 */

export type SparkleLook = Readonly<{ durationMs: number; burstRadius: number; particleSize: number; reducedMotionHoldMs: number }>;

/** One particle of a sparkle at one age: its offset from the burst point and its size (0 → not drawn). */
export interface SparkleParticleFrame {
  dx: number;
  dy: number;
  dz: number;
  size: number;
  done: boolean;
}

export function createSparkleParticleFrame(): SparkleParticleFrame {
  return { dx: 0, dy: 0, dz: 0, size: 0, done: true };
}

/** Life of one burst: reduced motion → reducedMotionHoldMs, else durationMs. */
export function sparkleDurationMs(look: SparkleLook, reducedMotion: boolean): number {
  return reducedMotion ? look.reducedMotionHoldMs : look.durationMs;
}

function writeDone(out: SparkleParticleFrame): SparkleParticleFrame {
  out.dx = 0;
  out.dy = 0;
  out.dz = 0;
  out.size = 0;
  out.done = true;
  return out;
}

/**
 * The particle along the unit direction `dir` at `ageMs`. Normal motion: u = age / durationMs; r = burstRadius·(1 − (1 − u)³),
 * offset = dir·r, size = particleSize·(1 − u); done (size 0) at u ≥ 1 or a negative age. Reduced motion: the same frame for every
 * age below the hold (offset = dir·burstRadius, size = particleSize), then done. Writes into `out` and returns it; no allocation.
 */
export function writeSparkleParticleAt(
  ageMs: number,
  reducedMotion: boolean,
  look: SparkleLook,
  dirX: number,
  dirY: number,
  dirZ: number,
  out: SparkleParticleFrame,
): SparkleParticleFrame {
  if (reducedMotion) {
    if (ageMs >= look.reducedMotionHoldMs) return writeDone(out);
    out.dx = dirX * look.burstRadius;
    out.dy = dirY * look.burstRadius;
    out.dz = dirZ * look.burstRadius;
    out.size = look.particleSize;
    out.done = false;
    return out;
  }
  const u = ageMs / look.durationMs;
  if (ageMs < 0 || u >= 1) return writeDone(out);
  const k = 1 - u;
  const r = look.burstRadius * (1 - k * k * k);
  out.dx = dirX * r;
  out.dy = dirY * r;
  out.dz = dirZ * r;
  out.size = look.particleSize * k;
  out.done = false;
  return out;
}
