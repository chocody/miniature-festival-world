import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ZONE_ITEM_CAP, ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { cylindricalSurfaceNormal, type NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import { parseOrnamentAppearance } from "@/core/customization/ornamentAppearance";
import type { OrnamentHookAnchor } from "@/core/customization/ornamentDesignGlb";
import type { PublicCreation } from "@/services/api/creationTypes";
import { bandOfTier, tiersOfBand, treeTierGeometry, type GrowingTreeConfig } from "./growingTree";
import type { GrowingTreeView } from "./growingTreeLayout";
import { linearStreamedZoneIds } from "./riverStretches";

/*
 * MFW-104 (backlog 16.18): where each public ornament of the ornament bands hangs. Pure and three-free. Every pose is derived
 * at render time from the stored coord and the band count N, never persisted (invariants A, B). Not exported from the
 * `@/core/world` barrel (the Christmas chunk must not pull the river modules).
 */

/** One kept ornament of a band, in the N-independent part of its pose. */
export interface TreeOrnamentPlacement {
  readonly id: string;
  readonly design: OrnamentDesignId;
  readonly tierId: number;
  readonly x: number;
  readonly z: number;
  /** heightRatio × tier height: N-independent; the world Y is the tier base Y (depends on N) plus this. */
  readonly yAboveTierBase: number;
  /** Outward unit normal of the tier frustum = model +Z (cached; N-independent). */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Model +Y: world up minus its normal part, normalised (tilts with the cone). */
  readonly ux: number;
  readonly uy: number;
  readonly uz: number;
}

const HALF_TURN_DEG = 180;

interface CachedBand {
  readonly band: number;
  readonly result: readonly TreeOrnamentPlacement[];
}
const PLACEMENT_CACHE = new WeakMap<GrowingTreeConfig, WeakMap<readonly PublicCreation[], CachedBand>>();

/**
 * The N-independent pose of one ornament on `coord` (a tree coord; its tier's shape and normal do not depend on N). Shared by the
 * ornament batches and the hang mesh (MFW-107): identical doubles for the same coord.
 */
export function treeSlotPlacement(
  tree: GrowingTreeConfig,
  coord: NormalizedCylindricalCoord,
  id: string,
  design: OrnamentDesignId,
): TreeOrnamentPlacement {
  // The tier's own band as the band count always contains the tier; the shape and the normal do not depend on N.
  const tier = treeTierGeometry(tree, coord.tierId, bandOfTier(tree, coord.tierId));
  const n = cylindricalSurfaceNormal(coord, tier);
  // Same formula as cylindricalCoordToWorld (identical doubles).
  const h = coord.heightRatio;
  const r = tier.bottomRadius + (tier.topRadius - tier.bottomRadius) * h;
  const a = (coord.angleDeg * Math.PI) / HALF_TURN_DEG;
  // u = up − (up·n)·n, normalised.
  const ux0 = -n.y * n.x;
  const uy0 = 1 - n.y * n.y;
  const uz0 = -n.y * n.z;
  const ulen = Math.hypot(ux0, uy0, uz0);
  return Object.freeze({
    id,
    design,
    tierId: coord.tierId,
    x: r * Math.sin(a),
    z: r * Math.cos(a),
    yAboveTierBase: h * tier.height,
    nx: n.x,
    ny: n.y,
    nz: n.z,
    ux: ux0 / ulen,
    uy: uy0 / ulen,
    uz: uz0 / ulen,
  });
}

function computeBandPlacements(tree: GrowingTreeConfig, band: number, items: readonly PublicCreation[]): readonly TreeOrnamentPlacement[] {
  const tiers = tiersOfBand(tree, band); // throws RangeError for an invalid band
  const out: TreeOrnamentPlacement[] = [];
  for (const item of items) {
    if (out.length >= ZONE_ITEM_CAP) break; // invariant E: at most ZONE_ITEM_CAP per band
    const parsed = parsePersistableCoord(item.coord);
    if (!parsed.ok || parsed.coord.mode !== "CYLINDRICAL_SURFACE") continue;
    const coord = parsed.coord;
    if (!tiers.includes(coord.tierId)) continue;
    const appearance = parseOrnamentAppearance(item.appearance);
    if (!appearance.ok) continue;
    out.push(treeSlotPlacement(tree, coord, item.id, appearance.appearance.design));
  }
  return Object.freeze(out);
}

/**
 * The kept ornaments of band `band`, in item order: a CYLINDRICAL_SURFACE coord on a tier of the band and a valid ornament
 * appearance; at most ZONE_ITEM_CAP. Bad items are dropped, never thrown; only an invalid band throws (RangeError).
 * Memoized per (tree, items array): the same array and band return the same frozen result.
 */
export function bandOrnamentPlacements(
  tree: GrowingTreeConfig,
  band: number,
  items: readonly PublicCreation[],
): readonly TreeOrnamentPlacement[] {
  let perTree = PLACEMENT_CACHE.get(tree);
  if (!perTree) {
    perTree = new WeakMap();
    PLACEMENT_CACHE.set(tree, perTree);
  }
  const cached = perTree.get(items);
  if (cached && cached.band === band) return cached.result;
  const result = computeBandPlacements(tree, band, items);
  perTree.set(items, { band, result });
  return result;
}

/**
 * The bands that hang ornaments: the nearest bands of the streamed window, linearStreamedZoneIds(band, N, r) with
 * r = min(ZONE_STREAM_LOAD_RADIUS, floor((renderedBandMax − 1) / 2)), in that function's order.
 */
export function ornamentBands(view: GrowingTreeView, renderedBandMax: number): readonly number[] {
  if (!Number.isInteger(renderedBandMax) || renderedBandMax < 1) {
    throw new RangeError(`renderedBandMax must be an integer >= 1, got ${renderedBandMax}`);
  }
  const r = Math.min(ZONE_STREAM_LOAD_RADIUS, Math.floor((renderedBandMax - 1) / 2));
  return linearStreamedZoneIds(view.band, view.bandCount, r);
}

export interface OrnamentInstancePlan {
  readonly bands: readonly number[];
  /** Every design key is present; instances ordered by band (in `bands` order), then by placement order. */
  readonly byDesign: Readonly<Record<OrnamentDesignId, readonly TreeOrnamentPlacement[]>>;
  readonly total: number;
}

/** Groups the placements of the streamed ornament bands by design. A band without a streamed entry contributes nothing. */
export function collectOrnamentInstances(
  tree: GrowingTreeConfig,
  bands: readonly number[],
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): OrnamentInstancePlan {
  const byDesign = Object.fromEntries(ORNAMENT_DESIGN_IDS.map((d) => [d, [] as TreeOrnamentPlacement[]])) as Record<
    OrnamentDesignId,
    TreeOrnamentPlacement[]
  >;
  let total = 0;
  for (const band of bands) {
    const items = streamed[band];
    if (!items) continue;
    for (const p of bandOrnamentPlacements(tree, band, items)) {
      byDesign[p.design].push(p);
      total += 1;
    }
  }
  for (const d of ORNAMENT_DESIGN_IDS) Object.freeze(byDesign[d]);
  return Object.freeze({ bands: Object.freeze([...bands]), byDesign: Object.freeze(byDesign), total });
}

/** tierId → treeTierGeometry(tree, t, n).baseY for every tier of `bands`. */
export function treeTierBaseYs(tree: GrowingTreeConfig, bands: readonly number[], n: number): ReadonlyMap<number, number> {
  const out = new Map<number, number>();
  for (const band of bands) for (const t of tiersOfBand(tree, band)) out.set(t, treeTierGeometry(tree, t, n).baseY);
  return out;
}

/**
 * Writes the 16 column-major floats of one ornament's instance matrix at out[offset…]; allocates nothing. Z′ = n, Y′ = u,
 * X′ = Y′ × Z′ (right-handed), each scaled by `scale`; the translation puts the model-local `hook` exactly on the slot
 * P = (x, tierBaseY + yAboveTierBase, z).
 */
export function writeTreeOrnamentMatrix(
  out: Float32Array,
  offset: number,
  p: TreeOrnamentPlacement,
  tierBaseY: number,
  scale: number,
  hook: OrnamentHookAnchor,
): void {
  const { nx, ny, nz, ux, uy, uz } = p;
  const xx = uy * nz - uz * ny;
  const xy = uz * nx - ux * nz;
  const xz = ux * ny - uy * nx;
  const py = tierBaseY + p.yAboveTierBase;
  out[offset] = xx * scale;
  out[offset + 1] = xy * scale;
  out[offset + 2] = xz * scale;
  out[offset + 3] = 0;
  out[offset + 4] = ux * scale;
  out[offset + 5] = uy * scale;
  out[offset + 6] = uz * scale;
  out[offset + 7] = 0;
  out[offset + 8] = nx * scale;
  out[offset + 9] = ny * scale;
  out[offset + 10] = nz * scale;
  out[offset + 11] = 0;
  out[offset + 12] = p.x - scale * (xx * hook.x + ux * hook.y + nx * hook.z);
  out[offset + 13] = py - scale * (xy * hook.x + uy * hook.y + ny * hook.z);
  out[offset + 14] = p.z - scale * (xz * hook.x + uz * hook.y + nz * hook.z);
  out[offset + 15] = 1;
}

/**
 * MFW-111: angleDeg of the CYLINDRICAL_SURFACE coord of the item `id` in `items`, or null (no items, no such id, any other coord
 * mode, an invalid coord). Read once per Find My request, never per frame.
 */
export function findTreeOrnamentAngleDeg(items: readonly PublicCreation[] | undefined, id: string): number | null {
  if (!items) return null;
  const item = items.find((x) => x.id === id);
  if (!item) return null;
  const parsed = parsePersistableCoord(item.coord);
  if (!parsed.ok || parsed.coord.mode !== "CYLINDRICAL_SURFACE") return null;
  return parsed.coord.angleDeg;
}

export interface OrnamentInstanceRef {
  readonly design: OrnamentDesignId;
  readonly index: number;
  readonly placement: TreeOrnamentPlacement;
}

/** MFW-111: where creation `id` sits in the plan: `plan.byDesign[design][index]` (the instance index applyChristmasOrnaments writes), or null. */
export function findOrnamentInstance(plan: OrnamentInstancePlan, id: string): OrnamentInstanceRef | null {
  for (const design of ORNAMENT_DESIGN_IDS) {
    const list = plan.byDesign[design];
    for (let index = 0; index < list.length; index++) {
      if (list[index].id === id) return { design, index, placement: list[index] };
    }
  }
  return null;
}
