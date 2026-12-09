import { resolveHouseFeatures, type LocalOffset } from "./houseFeatures";
import type { InstanceTransform } from "./riverEnvironment";

/*
 * MFW-105 (backlog 16.19): a static village on rings around a vertical axis (the Christmas tree). Pure and three-free; render-time
 * only, never persisted (invariants A, B). Not exported from the `@/core/world` barrel (the Christmas chunk must not pull the river
 * modules). Angles follow trunkBasePropAnchor: 0° = +Z, position (r·sin a, groundY, r·cos a).
 */

export interface RingPlacement {
  readonly angleDeg: number;
  readonly radius: number;
  readonly scale: number;
}
export interface RingVillagerPlacement extends RingPlacement {
  readonly hat: boolean;
}
/** A clump on a pine, in pine-local units (× the pine scale): height of its centre above the pine base and its radius. */
export interface RingClumpOffset {
  readonly y: number;
  readonly radius: number;
}
/** "AXIS": local +Z faces the ring centre; "OUT": local +Z faces away from it. */
export type RingFacing = "AXIS" | "OUT";

export interface RingVillageDefinition {
  readonly houses: readonly RingPlacement[];
  readonly houseWindows: readonly LocalOffset[];
  readonly pines: readonly RingPlacement[];
  readonly pineClumps: readonly RingClumpOffset[];
  readonly pineSnowCap: RingClumpOffset;
  readonly lamps: readonly RingPlacement[];
  readonly villagers: readonly RingVillagerPlacement[];
  readonly snowmen: readonly RingPlacement[];
}

export interface RingVillageLayout {
  readonly houses: readonly InstanceTransform[];
  readonly houseWindows: readonly InstanceTransform[];
  readonly pineTrunks: readonly InstanceTransform[];
  readonly pineClumps: readonly InstanceTransform[];
  readonly pineSnowCaps: readonly InstanceTransform[];
  readonly lamps: readonly InstanceTransform[];
  readonly snowmen: readonly InstanceTransform[];
}

const DEG_TO_RAD = Math.PI / 180;

function assertPlacement(p: RingPlacement): void {
  if (!Number.isFinite(p.angleDeg)) throw new RangeError(`ring placement angle must be finite, got ${p.angleDeg}`);
  if (!(p.radius > 0)) throw new RangeError(`ring placement radius must be > 0, got ${p.radius}`);
  if (!(p.scale > 0)) throw new RangeError(`ring placement scale must be > 0, got ${p.scale}`);
}

/** Base at (r·sin a, groundY, r·cos a); yaw a ("OUT") or a + π ("AXIS"), not wrapped; scale as placed. */
export function ringPlacementTransform(p: RingPlacement, groundY: number, facing: RingFacing): InstanceTransform {
  assertPlacement(p);
  const a = p.angleDeg * DEG_TO_RAD;
  return Object.freeze({
    position: Object.freeze({ x: p.radius * Math.sin(a), y: groundY, z: p.radius * Math.cos(a) }),
    yawRad: facing === "OUT" ? a : a + Math.PI,
    scale: p.scale,
  });
}

/** `count` frozen placements at `startDeg + (360 / count) * k`, all at `radius` and `scale` (MFW-136). */
export function evenRingPlacements(count: number, startDeg: number, radius: number, scale: number): readonly RingPlacement[] {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`ring placement count must be an integer >= 1, got ${count}`);
  const step = 360 / count;
  return Object.freeze(
    Array.from({ length: count }, (_, k) => {
      const p: RingPlacement = Object.freeze({ angleDeg: startDeg + step * k, radius, scale });
      assertPlacement(p);
      return p;
    }),
  );
}

function clumpAt(pine: InstanceTransform, c: RingClumpOffset): InstanceTransform {
  if (!(c.radius > 0)) throw new RangeError(`pine clump radius must be > 0, got ${c.radius}`);
  return Object.freeze({
    position: Object.freeze({ x: pine.position.x, y: pine.position.y + c.y * pine.scale, z: pine.position.z }),
    yawRad: pine.yawRad,
    scale: c.radius * pine.scale,
  });
}

/** Every static instance of the village (villagers apart: ringVillagers picks them per tier). Frozen arrays. */
export function buildRingVillageLayout(def: RingVillageDefinition, groundY: number): RingVillageLayout {
  def.villagers.forEach(assertPlacement); // placed per tier by ringVillagers; a bad entry fails here already
  const houses = def.houses.map((p) => ringPlacementTransform(p, groundY, "AXIS"));
  const pineTrunks = def.pines.map((p) => ringPlacementTransform(p, groundY, "OUT"));
  const pineClumps: InstanceTransform[] = [];
  const pineSnowCaps: InstanceTransform[] = [];
  for (const pine of pineTrunks) {
    for (const c of def.pineClumps) pineClumps.push(clumpAt(pine, c));
    pineSnowCaps.push(clumpAt(pine, def.pineSnowCap));
  }
  return Object.freeze({
    houses: Object.freeze(houses),
    houseWindows: Object.freeze(resolveHouseFeatures(houses, def.houseWindows)),
    pineTrunks: Object.freeze(pineTrunks),
    pineClumps: Object.freeze(pineClumps),
    pineSnowCaps: Object.freeze(pineSnowCaps),
    lamps: Object.freeze(def.lamps.map((p) => ringPlacementTransform(p, groundY, "OUT"))),
    snowmen: Object.freeze(def.snowmen.map((p) => ringPlacementTransform(p, groundY, "OUT"))),
  });
}

/** The first `count` villagers (facing the axis) and the hats of those with `hat: true`. */
export function ringVillagers(
  def: RingVillageDefinition,
  groundY: number,
  count: number,
): { readonly bodies: readonly InstanceTransform[]; readonly hats: readonly InstanceTransform[] } {
  if (!Number.isInteger(count) || count < 0 || count > def.villagers.length) {
    throw new RangeError(`villager count must be an integer in [0, ${def.villagers.length}], got ${count}`);
  }
  const chosen = def.villagers.slice(0, count);
  const bodies = chosen.map((v) => ringPlacementTransform(v, groundY, "AXIS"));
  const hats = bodies.filter((_, i) => chosen[i].hat);
  return Object.freeze({ bodies: Object.freeze(bodies), hats: Object.freeze(hats) });
}
