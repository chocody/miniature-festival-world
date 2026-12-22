import { ZONE_ID_MIN } from "@/config/world.config";
import { tiersOfBand, treeTierGeometry, type GrowingTreeConfig } from "./growingTree";
import { linearStreamedZoneIds, linearZoneCount } from "./riverStretches";

/*
 * MFW-100 (plan L16 §16.14): which part of the growing tree is mounted and where it sits, for a band count N and the current band.
 * Pure and three-free; render-time only, never persisted (invariants A, B). Not exported from the `@/core/world` barrel (the
 * Christmas chunk must not pull the river modules). Callers memoize the layout on (N, band) and never compute it per frame.
 */

export interface GrowingTreeView {
  readonly bandCount: number;
  readonly band: number;
}

/** N = min(linearZoneCount(zoneCount, currentZoneId ?? ZONE_ID_MIN), maxBands); band = clamp(currentZoneId ?? N, 1, N). */
export function growingTreeView(tree: GrowingTreeConfig, zoneCount: number | null, currentZoneId: number | null): GrowingTreeView {
  const bandCount = Math.min(linearZoneCount(zoneCount, currentZoneId ?? ZONE_ID_MIN), tree.maxBands);
  const band = Math.min(Math.max(currentZoneId ?? bandCount, ZONE_ID_MIN), bandCount);
  return Object.freeze({ bandCount, band });
}

export interface GrowingTreeLayout extends GrowingTreeView {
  /** linearStreamedZoneIds(band, bandCount, radius), same order. */
  readonly mountedBands: readonly number[];
  /** The bands whose tiers are drawn: the mounted ones, except those far from an open overview (MFW-173); or those around `passing` (MFW-174). */
  readonly drawnBands: readonly number[];
  /** MFW-173: the other bands an overview shows, as plain tiers (no ornaments, nothing requested). Empty without one. */
  readonly plainBands: readonly number[];
  /** The crown band (ZONE_ID_MIN) is drawn: crown and star. */
  readonly crownMounted: boolean;
  /** The newest band (bandCount) is drawn: trunk, ground and the gift-pile anchor. */
  readonly baseMounted: boolean;
  /** treeTierGeometry(C − 1, N).baseY. */
  readonly crownBaseY: number;
  /** Top of tier 0: baseY(0) + height(0). */
  readonly treeTopY: number;
  /** Base Y of every skirt tier of the drawn bands ≥ 2, ascending tierId. Frozen. */
  readonly skirtTierBaseYs: readonly number[];
  /** The same for the plain bands. */
  readonly plainTierBaseYs: readonly number[];
  /** Camera focus: the midpoint of the current band's vertical span. */
  readonly focusY: number;
}

/**
 * MFW-173: the bands an overview shows around `band`, at most 2 × radius + 1 drawn in all. `open` false: the way back in, when the
 * mounted window is drawn wherever it is, and the plain bands furthest from it make room.
 */
export interface TreeOverviewWindow {
  readonly band: number;
  readonly radius: number;
  readonly open: boolean;
}

/** The bands an overview shows: 2 × radius + 1 of them (or all), with `band` in the middle where the tree goes on both ways. */
export function overviewBands(band: number, n: number, radius: number): readonly number[] {
  const first = Math.max(Math.min(band - radius, n - 2 * radius), ZONE_ID_MIN);
  return Array.from({ length: Math.min(2 * radius + 1, n) }, (_, i) => first + i);
}

const NO_BANDS: readonly number[] = Object.freeze([]);

function plainBandsOf(shown: readonly number[], mounted: readonly number[], drawn: number, { radius }: TreeOverviewWindow): readonly number[] {
  const home = mounted[0]; // the visitor's band
  const plain = shown.filter((b) => !mounted.includes(b)).sort((a, b) => Math.abs(a - home) - Math.abs(b - home));
  return Object.freeze(plain.slice(0, 2 * radius + 1 - drawn));
}

function skirtBaseYs(tree: GrowingTreeConfig, bands: readonly number[], n: number): readonly number[] {
  const tiers: number[] = [];
  for (const b of bands) if (b > ZONE_ID_MIN) tiers.push(...tiersOfBand(tree, b));
  tiers.sort((a, b) => a - b);
  return Object.freeze(tiers.map((t) => treeTierGeometry(tree, t, n).baseY));
}

/**
 * Layout of the mounted window. `topMargin` extends band 1 above the top of tier 0 (the star). MFW-174 `passing`: the band under a camera
 * that is far from the visitor's band; the same number of tiers is drawn there instead, and nothing is mounted or requested for them.
 */
export function growingTreeLayout(
  tree: GrowingTreeConfig,
  view: GrowingTreeView,
  radius: number,
  topMargin: number,
  overview: TreeOverviewWindow | null = null,
  passing: number | null = null,
): GrowingTreeLayout {
  const { bandCount: n, band } = view;
  const c = tree.crownTiers.length;
  const mountedBands = linearStreamedZoneIds(band, n, radius);
  const shown = overview === null ? mountedBands : overviewBands(overview.band, n, overview.radius);
  const drawnBands = overview?.open
    ? Object.freeze(mountedBands.filter((b) => shown.includes(b)))
    : overview === null && passing !== null
      ? linearStreamedZoneIds(passing, n, radius)
      : mountedBands;
  const plainBands = overview === null ? NO_BANDS : plainBandsOf(shown, mountedBands, drawnBands.length, overview);
  const isDrawn = (b: number) => drawnBands.includes(b) || plainBands.includes(b);
  const crownMounted = isDrawn(ZONE_ID_MIN);
  const baseMounted = isDrawn(n);
  const crownBaseY = treeTierGeometry(tree, c - 1, n).baseY;
  const tier0 = treeTierGeometry(tree, 0, n);
  const treeTopY = tier0.baseY + tier0.height;

  const skirtTierBaseYs = skirtBaseYs(tree, drawnBands, n);
  const plainTierBaseYs = skirtBaseYs(tree, plainBands, n);

  const bandTiers = tiersOfBand(tree, band);
  const lastTier = bandTiers[bandTiers.length - 1];
  const firstTier = bandTiers[0];
  const bottom = band === n ? tree.groundY : treeTierGeometry(tree, lastTier, n).baseY;
  let top: number;
  if (band === ZONE_ID_MIN) top = treeTopY + topMargin;
  else {
    const first = treeTierGeometry(tree, firstTier, n);
    top = first.baseY + first.height;
  }
  const focusY = (bottom + top) / 2;

  return Object.freeze({
    bandCount: n,
    band,
    mountedBands,
    drawnBands,
    plainBands,
    crownMounted,
    baseMounted,
    crownBaseY,
    treeTopY,
    skirtTierBaseYs,
    plainTierBaseYs,
    focusY,
  });
}

/** [t] = baseY(t, 1) − baseY(C − 1, 1): each crown tier's base above the crown base. Independent of N. Frozen. */
export function crownTierOffsets(tree: GrowingTreeConfig): readonly number[] {
  const c = tree.crownTiers.length;
  const base = treeTierGeometry(tree, c - 1, 1).baseY;
  return Object.freeze(tree.crownTiers.map((_, t) => treeTierGeometry(tree, t, 1).baseY - base));
}

/** A prop reservation at the trunk base, on the ground. */
export interface TrunkBasePropReservation {
  readonly angleDeg: number;
  readonly footprintRadius: number;
  readonly height: number;
}

export interface TrunkBasePropAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly footprintRadius: number;
  readonly height: number;
}

const DEG_TO_RAD = Math.PI / 180;
const noNegZero = (v: number) => (v === 0 ? 0 : v);

/**
 * Centre of a prop standing against the trunk: d = trunkRadius + footprintRadius, x = d·sin a, z = d·cos a (0° = +Z, the
 * CylindricalCoord convention), y = groundY. There is no band-count input, so the anchor never moves when the tree grows.
 */
export function trunkBasePropAnchor(
  tree: GrowingTreeConfig,
  trunkRadius: number,
  prop: TrunkBasePropReservation,
): TrunkBasePropAnchor {
  const d = trunkRadius + prop.footprintRadius;
  const a = prop.angleDeg * DEG_TO_RAD;
  return Object.freeze({
    x: noNegZero(d * Math.sin(a)),
    y: noNegZero(tree.groundY),
    z: noNegZero(d * Math.cos(a)),
    footprintRadius: prop.footprintRadius,
    height: prop.height,
  });
}
