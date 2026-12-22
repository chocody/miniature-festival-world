/*
 * MFW-169 (backlog 16.47): the wave of brighter light a tap on the Christmas tree sends up its fairy lights. Pure and
 * allocation-free after createTreeLightWave; render-only. Reduced motion: one steady brightening instead of a moving crest.
 */

export interface TreeLightWaveSpec {
  readonly durationMs: number;
  /** The light reaches this far above the crest … */
  readonly leadLength: number;
  /** … and this far below it. */
  readonly tailLength: number;
  /** Reduced motion: how long and how much every light is brighter. */
  readonly staticMs: number;
  readonly staticBoost: number;
}

export interface TreeLightWaveState {
  kind: "idle" | "wave" | "static";
  /** NaN until the first frame after a start, so a slow first frame skips nothing. */
  startedAtMs: number;
  fromY: number;
  toY: number;
  crestY: number;
}

export function createTreeLightWave(): TreeLightWaveState {
  return { kind: "idle", startedAtMs: Number.NaN, fromY: 0, toY: 0, crestY: 0 };
}

/** Starts one wave over [lowY, highY]; false (nothing changes) while one runs or for a range that is not finite. */
export function startTreeLightWave(
  wave: TreeLightWaveState,
  lowY: number,
  highY: number,
  reducedMotion: boolean,
  spec: TreeLightWaveSpec,
): boolean {
  if (wave.kind !== "idle" || !(highY >= lowY) || !Number.isFinite(highY - lowY)) return false;
  wave.kind = reducedMotion ? "static" : "wave";
  wave.startedAtMs = Number.NaN;
  wave.fromY = lowY - spec.leadLength;
  wave.toY = highY + spec.tailLength;
  wave.crestY = wave.fromY;
  return true;
}

export function cancelTreeLightWave(wave: TreeLightWaveState): void {
  wave.kind = "idle";
}

/** Moves the crest to `nowMs`; false once the wave is over (then idle). */
export function stepTreeLightWave(wave: TreeLightWaveState, nowMs: number, spec: TreeLightWaveSpec): boolean {
  if (wave.kind === "idle") return false;
  if (Number.isNaN(wave.startedAtMs)) wave.startedAtMs = nowMs;
  const t = (nowMs - wave.startedAtMs) / (wave.kind === "wave" ? spec.durationMs : spec.staticMs);
  if (t >= 1) {
    wave.kind = "idle";
    return false;
  }
  wave.crestY = wave.fromY + (wave.toY - wave.fromY) * Math.max(t, 0);
  return true;
}

/** Extra light in [0, 1] of a bulb at height y: 1 on the crest, easing to 0 at both ends of the wave. */
export function treeLightBoost(wave: TreeLightWaveState, y: number, spec: TreeLightWaveSpec): number {
  if (wave.kind === "idle") return 0;
  if (wave.kind === "static") return spec.staticBoost;
  const d = y - wave.crestY;
  const x = d >= 0 ? d / spec.leadLength : -d / spec.tailLength;
  if (x >= 1) return 0;
  const k = 1 - x * x;
  return k * k;
}
