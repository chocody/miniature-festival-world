import { ZONE_ID_MIN } from "@/config/world.config";
import type { ConstellationSkyConfig } from "@/core/world/constellationSky";
import { skyRenderZoneCount } from "@/core/world/skyBackdrop";
import { stepTreeRise, type TreeRiseConfig, type TreeRiseState } from "./treeGrowth";
import {
  beginTreeRigFlight,
  endTreeRigFlight,
  treeRigBounds,
  type TreeBandMetrics,
  type TreeRigBounds,
  type TreeRigPose,
  type TreeRigState,
} from "./treeRig";

/*
 * MFW-137 (backlog 17.12): the New Year sky maps onto the 16.17 tree rig. Zone n is band n: the sky is a "tree" whose band heights
 * are the zone row pitch, whose top is the top of zone 1 and whose newest band (the plaza focus) is the newest zone. The depth is
 * kept below the top of the sky, so a growth (N + 1) moves the top up by one pitch and the view stays on the same zones.
 * Pure: no three, no React. skyRigMetrics / skyRigBounds / skyRigView allocate (once per config or per N); the flight functions
 * mutate in place.
 */

export interface SkyRigView {
  /** Zones the sky renders (1..maxZones). */
  readonly zoneCount: number;
  /** The zone the camera follows (1..zoneCount). */
  readonly zone: number;
}

/**
 * Band metrics of the sky. treeTopY(m, n) = baseY + n·rowPitch = the top of zone 1 in an n-zone sky; bandTopDepth(m, b) is the top
 * of zone b below it. groundY is chosen so the newest zone's focus depth (bandFocusDepth(m, n, n), the midpoint of the band's span
 * from its top to groundY) puts the focus at plazaFocusY: top − depth = plazaFocusY ⇒ groundY = 2·plazaFocusY − (baseY + zoneHeight).
 * For b < n the focus is the middle of zone b. Throws RangeError when rowPitch ≠ zoneHeight (rows tile) or plazaFocusY is not finite.
 */
export function skyRigMetrics(sky: ConstellationSkyConfig, plazaFocusY: number): TreeBandMetrics {
  if (sky.rowPitch !== sky.zoneHeight) throw new RangeError(`rowPitch ${sky.rowPitch} must equal zoneHeight ${sky.zoneHeight}`);
  if (!Number.isFinite(plazaFocusY)) throw new RangeError(`plazaFocusY must be finite: ${plazaFocusY}`);
  return Object.freeze({
    groundY: 2 * plazaFocusY - (sky.baseY + sky.zoneHeight),
    crownBaseY: sky.baseY,
    crownBandHeight: sky.rowPitch,
    skirtBandHeight: sky.rowPitch,
    topMargin: 0,
  });
}

/**
 * Depth bounds (zone 1's focus to the plaza focus) and the pan bounds: a view `viewWidth` wide (the narrowest framed one, a phone)
 * reaches both sides of the zone and stops there. Frozen.
 */
export function skyRigBounds(m: TreeBandMetrics, zoneCount: number, sky: ConstellationSkyConfig, viewWidth: number): TreeRigBounds {
  const half = Math.max(0, (sky.zoneWidth - viewWidth) / 2);
  return Object.freeze({
    ...treeRigBounds(m, zoneCount),
    minPanX: sky.centerX - half,
    maxPanX: sky.centerX + half,
  });
}

/** Zone count and followed zone from the world store: never throws. A null / bad zone follows the newest. Frozen. */
export function skyRigView(sky: ConstellationSkyConfig, zoneCount: number | null, currentZoneId: number | null): SkyRigView {
  const zc = zoneCount !== null && Number.isFinite(zoneCount) && zoneCount >= ZONE_ID_MIN ? zoneCount : null;
  const cz = currentZoneId !== null && Number.isSafeInteger(currentZoneId) && currentZoneId >= ZONE_ID_MIN ? currentZoneId : null;
  const count = skyRenderZoneCount(sky, Math.max(zc ?? ZONE_ID_MIN, cz ?? ZONE_ID_MIN));
  return Object.freeze({ zoneCount: count, zone: Math.min(cz ?? count, count) });
}

/**
 * Starts a flight to `to` on the 16.23 integrator as its clock: flight.offset = from − target (so the depth starts where it is and
 * springs to the target), keeping the velocity of a flight already running. The first frame does not advance (no demand-mode delta
 * jump). The yaw is not used in PAN mode.
 */
export function beginSkyFlight(rig: TreeRigState, flight: TreeRiseState, to: TreeRigPose): void {
  const from = rig.depth;
  const running = rig.phase === "FLIGHT";
  beginTreeRigFlight(rig, to);
  rig.velocityPan = 0;
  flight.offset = from - rig.targetDepth;
  if (!running) flight.velocity = 0;
  flight.cameraRides = true;
  flight.awaitingFirstFrame = true;
}

/** Advances a sky flight by dtMs. Returns true while it is moving; false (and not FLIGHT) once at rest, exactly on the target. */
export function stepSkyFlight(rig: TreeRigState, flight: TreeRiseState, dtMs: number, reducedMotion: boolean, cfg: TreeRiseConfig): boolean {
  if (rig.phase !== "FLIGHT") return false;
  const moving = stepTreeRise(flight, dtMs, reducedMotion, cfg);
  rig.depth = rig.targetDepth + flight.offset;
  if (!moving) endTreeRigFlight(rig, rig.targetYawRad, rig.targetDepth, 0);
  return moving;
}
