import { CHRISTMAS_SNOW_TIERS, type QualityTier, type RenderTier } from "@/config/performance.config";
import type { MoteFrameOut } from "./moteFan";

/**
 * MFW-123 falling snow (backlog 16.37): a fixed volume over the plaza, flakes fall from the top to the ground and wrap, with a tiny
 * sway circle. Pure functions of config and the wall clock; reduced motion freezes the t = 0 frame. Render-time only, nothing
 * persisted (invariant A).
 */

export interface SnowfallSpec {
  readonly volumeRadius: number; // flakes start inside this disc around the tree axis (world units)
  readonly topHeight: number; // a flake falls from groundY + topHeight to groundY
  readonly fallPeriodMs: number; // time for one fall top → ground
  readonly swayRadius: number; // horizontal drift circle radius
  readonly swayPeriodMs: number;
  readonly flakeRadius: number; // scale of the unit crossed fan
}
export interface SnowFlakeAnchor {
  readonly x: number;
  readonly z: number;
  readonly fallPhase: number;
  readonly swayPhase: number;
}
export interface SnowfallSettings {
  readonly tier: RenderTier;
  readonly flakeCount: number;
  readonly falling: boolean;
  readonly idleRedrawIntervalMs: number | null;
}

/** Golden-ratio conjugate: low-discrepancy scatter over the plaza (the k-th point never clumps with earlier ones). */
const GOLDEN_SCATTER = (Math.sqrt(5) - 1) / 2;
/** Silver-ratio conjugate: an independent low-discrepancy sequence for the second scatter axis. */
const SILVER_SCATTER = Math.SQRT2 - 1;
const FULL_TURN = 2 * Math.PI;

const frac = (x: number) => x - Math.floor(x);

/** Tier and reduced motion → what the snow shows and whether it moves. LOW has no flakes; reduced motion draws them static. */
export function resolveSnowfallSettings(qualityTier: QualityTier, reducedMotion: boolean): SnowfallSettings {
  const tier: RenderTier = qualityTier;
  const t = CHRISTMAS_SNOW_TIERS[tier];
  const falling = t.flakeCount > 0 && !reducedMotion;
  return Object.freeze({
    tier,
    flakeCount: t.flakeCount,
    falling,
    idleRedrawIntervalMs: falling ? t.idleRedrawIntervalMs : null,
  });
}

/** Deterministic flake anchors, uniform over the disc. Allocates: prepare time only. */
export function prepareSnowFlakeAnchors(count: number, spec: SnowfallSpec): readonly SnowFlakeAnchor[] {
  if (!Number.isInteger(count) || count < 0) throw new RangeError("flake count must be an integer >= 0");
  const anchors: SnowFlakeAnchor[] = [];
  for (let k = 0; k < count; k++) {
    const u = frac(k * GOLDEN_SCATTER);
    const v = frac(k * SILVER_SCATTER);
    const w = frac(k * (GOLDEN_SCATTER + SILVER_SCATTER));
    const r = spec.volumeRadius * Math.sqrt(u);
    const theta = FULL_TURN * v;
    anchors.push(Object.freeze({ x: r * Math.cos(theta), z: r * Math.sin(theta), fallPhase: w, swayPhase: u }));
  }
  return Object.freeze(anchors);
}

/** Outside the per-frame writer, so its body stays allocation-free (the instancing audit greps it). */
function invalidTime(): RangeError {
  return new RangeError("timeMs must be finite");
}

/** Allocation-free: fall top → ground (wrapping) plus a sway circle. Not animated = the t = 0 frame. */
export function snowFlakeFrameInto(
  anchor: SnowFlakeAnchor,
  timeMs: number,
  animated: boolean,
  groundY: number,
  spec: SnowfallSpec,
  out: MoteFrameOut,
): MoteFrameOut {
  if (!Number.isFinite(timeMs)) throw invalidTime();
  const t = animated ? timeMs : 0;
  const f = frac(anchor.fallPhase + t / spec.fallPeriodMs);
  out.y = groundY + spec.topHeight * (1 - f);
  const a = FULL_TURN * (t / spec.swayPeriodMs + anchor.swayPhase);
  out.x = anchor.x + spec.swayRadius * Math.cos(a);
  out.z = anchor.z + spec.swayRadius * Math.sin(a);
  out.radius = spec.flakeRadius;
  return out;
}
