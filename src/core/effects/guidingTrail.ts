import type { GuidingStarState, GuidingStarView } from "./guidingStar";
import { createObjectPool, type ObjectPool } from "./objectPool";

/*
 * MFW-170: the sparkles behind the guiding star and its landing burst, from one fixed pool (invariant E). A sparkle keeps its place in
 * tree space but is carried along with most of the camera's travel: the camera covers tens of units in a few frames, and a trail fixed
 * to the tree would be gone at once. Pure; nothing is allocated after createGuidingTrail.
 */

export interface GuidingTrailSpec {
  readonly lifeMs: number;
  readonly burstLifeMs: number;
  /** Share of the pool the trail uses; the rest is the burst. */
  readonly trailShare: number;
  /** Share of the camera's travel a sparkle is carried along. */
  readonly carry: number;
  /** Sideways scatter of a trail sparkle, how far it sinks, and the reach of the burst (world units). */
  readonly scatter: number;
  readonly sink: number;
  readonly burstRadius: number;
  /** Size of a sparkle (half width, world units) and the smallest share of it. */
  readonly size: number;
  readonly smallest: number;
  readonly twinkles: number;
}

export interface GuidingSparkState {
  angleRad: number;
  depth: number;
  radius: number;
  /** Where it drifts to, in the view plane. */
  right: number;
  up: number;
  size: number;
  lifeMs: number;
  /** Phase of the twinkle. */
  phase: number;
}

export interface GuidingTrail {
  readonly pool: ObjectPool<GuidingSparkState>;
  /** Sparkles made so far (varies their size and direction). */
  made: number;
  /** Time since the last trail sparkle. */
  sinceMs: number;
  /** The view and the star of the last step. */
  yawRad: number;
  viewDepth: number;
  leadRad: number;
  drop: number;
  radius: number;
}

const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const GOLDEN_SHARE = (Math.sqrt(5) - 1) / 2;
const TURN = 2 * Math.PI;

export function createGuidingTrail(capacity: number): GuidingTrail {
  const pool = createObjectPool<GuidingSparkState>(capacity, () => ({
    angleRad: 0,
    depth: 0,
    radius: 0,
    right: 0,
    up: 0,
    size: 0,
    lifeMs: 0,
    phase: 0,
  }));
  return { pool, made: 0, sinceMs: 0, yawRad: Number.NaN, viewDepth: 0, leadRad: 0, drop: 0, radius: 0 };
}

export function clearGuidingTrail(t: GuidingTrail): void {
  t.pool.releaseAll();
  t.yawRad = Number.NaN;
}

function spark(t: GuidingTrail, bornMs: number, angleRad: number, depth: number, radius: number, reach: number, sink: number, lifeMs: number) {
  const { state } = t.pool.acquire(bornMs);
  const n = t.made++;
  const share = (n * GOLDEN_SHARE) % 1;
  const direction = n * GOLDEN_ANGLE_RAD;
  const far = (reach * (1 + 2 * share)) / 3;
  state.angleRad = angleRad;
  state.depth = depth;
  state.radius = radius;
  state.right = Math.cos(direction) * far;
  state.up = Math.sin(direction) * far - sink;
  state.size = share;
  state.lifeMs = lifeMs;
  state.phase = share * TURN;
}

/** After stepGuidingStar: carries the sparkles, ends the old ones and drops new ones along the way since the last frame. */
export function stepGuidingTrail(t: GuidingTrail, s: GuidingStarState, dtMs: number, view: GuidingStarView, spec: GuidingTrailSpec): void {
  const known = !Number.isNaN(t.yawRad);
  if (known) {
    const yaw = (view.yawRad - t.yawRad) * spec.carry;
    const depth = (view.depth - t.viewDepth) * spec.carry;
    for (let i = 0; i < t.pool.capacity; i++) {
      const e = t.pool.entryAt(i);
      if (!e.active) continue;
      if (s.clockMs - e.startedAtMs >= e.state.lifeMs) {
        t.pool.release(e);
        continue;
      }
      e.state.angleRad += yaw;
      e.state.depth += depth;
    }
  }
  if (s.phase === "lead") {
    const every = spec.lifeMs / (t.pool.capacity * spec.trailShare);
    t.sinceMs = known ? t.sinceMs + dtMs : 0;
    while (t.sinceMs >= every) {
      t.sinceMs -= every;
      const back = dtMs > 0 ? Math.min(1, t.sinceMs / dtMs) : 0; // 0 = the star now, 1 = the star on the last frame
      const lead = s.leadRad + (t.leadRad - s.leadRad) * back;
      const drop = s.drop + (t.drop - s.drop) * back;
      const radius = s.radius + (t.radius - s.radius) * back;
      spark(t, s.clockMs - t.sinceMs, view.yawRad + lead, view.depth + drop, radius, spec.scatter, spec.sink, spec.lifeMs);
    }
  }
  t.yawRad = view.yawRad;
  t.viewDepth = view.depth;
  t.leadRad = s.leadRad;
  t.drop = s.drop;
  t.radius = s.radius;
}

/** The landing: the rest of the pool flies out from the star. */
export function burstGuidingTrail(t: GuidingTrail, s: GuidingStarState, spec: GuidingTrailSpec): void {
  const count = Math.floor(t.pool.capacity * (1 - spec.trailShare));
  for (let i = 0; i < count; i++) spark(t, s.clockMs, s.angleRad, s.depth, s.radius, spec.burstRadius, 0, spec.burstLifeMs);
}

/** One sparkle on the view plane, from the point where it was made. */
export interface GuidingSparkFrame {
  right: number;
  up: number;
  size: number;
}

/** Shoots out, slows down and shrinks away while it twinkles. */
export function writeGuidingSparkAt(e: Readonly<GuidingSparkState>, ageMs: number, spec: GuidingTrailSpec, out: GuidingSparkFrame): void {
  const u = Math.min(1, Math.max(0, ageMs / e.lifeMs));
  const gone = 1 - u;
  const k = 1 - gone * gone * gone;
  out.right = e.right * k;
  out.up = e.up * k;
  const twinkle = (1 + Math.cos(e.phase + u * spec.twinkles * TURN)) / 2;
  out.size = (spec.size * (spec.smallest + (1 - spec.smallest) * e.size) * gone * (1 + twinkle)) / 2;
}
