import { ZONE_ID_MIN } from "@/config/world.config";
import { bandAtDepth, bandFocusDepth, treeTopY, type TreeBandMetrics } from "@/core/camera/treeRig";
import type { TreeTravelView } from "@/core/camera/treeTravel";

/*
 * MFW-174 (backlog 16.50): the pure half of the navigator's rail. Places on the rail are always true to the tree's height: a share of the
 * way from the star's tip (0) to the ground (1). Only the drawing is not to scale. DRAFT look values (owner reviews from the screenshots).
 */

/** The frame never gets smaller than this share of the rail (17 px of 192), however tall the tree is. */
export const TREE_RAIL_MIN_FRAME = 0.09;
/** A press that moves further than this (CSS px) is a drag, not a tap. Technical. */
export const TREE_RAIL_SLOP_PX = 4;
/** Bands per Page Up / Page Down. */
export const TREE_RAIL_PAGE_BANDS = 5;

const between = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

const starTip = (m: TreeBandMetrics) => -m.topMargin;
const railLength = (m: TreeBandMetrics, n: number) => treeTopY(m, n) - m.groundY - starTip(m);

/** The place of a depth on the rail; below 0 or above 1 past the ends of the tree. */
export const railShare = (m: TreeBandMetrics, n: number, depth: number): number => (depth - starTip(m)) / railLength(m, n);
/** The depth at a place on the rail. */
export const railDepth = (m: TreeBandMetrics, n: number, share: number): number => starTip(m) + share * railLength(m, n);

export interface RailFrame {
  readonly top: number;
  readonly height: number;
}

/** The frame around what is visible, inside the rail. Null before the first frame of the scene. */
export function railFrame(m: TreeBandMetrics, n: number, view: Pick<TreeTravelView, "top" | "bottom">): RailFrame | null {
  const top = between(railShare(m, n, view.top), 0, 1);
  const bottom = between(railShare(m, n, view.bottom), 0, 1);
  if (!(bottom >= top)) return null;
  const height = Math.max(bottom - top, TREE_RAIL_MIN_FRAME);
  return { top: between((top + bottom - height) / 2, 0, 1 - height), height };
}

/** Where a key of the slider goes from `depth` (up is toward the star), or null for any other key. */
export function railKeyDepth(key: string, m: TreeBandMetrics, n: number, depth: number): number | null {
  const at = bandAtDepth(m, n, depth);
  const to: Readonly<Record<string, number>> = {
    ArrowUp: at - 1,
    ArrowLeft: at - 1,
    ArrowDown: at + 1,
    ArrowRight: at + 1,
    PageUp: at - TREE_RAIL_PAGE_BANDS,
    PageDown: at + TREE_RAIL_PAGE_BANDS,
    Home: ZONE_ID_MIN,
    End: n,
  };
  return Object.hasOwn(to, key) ? bandFocusDepth(m, n, between(to[key], ZONE_ID_MIN, n)) : null;
}

/** The drawing's box: x in rail px, y in hundredths of its height. */
export const TREE_ART_BOX = Object.freeze({ width: 44, height: 100 });
const TIERS = Object.freeze({ base: 4, perBand: 2, max: 14 });
/** Half widths, px: the first tier's, how much each next one adds, and the widest. */
const HALF = Object.freeze({ first: 6, step: 3, max: 17 });
/** A tier's upper edge is this share of its lower one, and each tier overlaps the next by this much of its height. */
const TAPER = 0.55;
const OVERLAP = 0.2;

/** The tree of n bands as tier outlines, top first: a taller tree has more of them up to a legible number, then only the rail is denser. */
export function treeArtTiers(n: number): readonly string[] {
  const count = Math.min(TIERS.base + TIERS.perBand * n, TIERS.max);
  const step = TREE_ART_BOX.height / count;
  const x = TREE_ART_BOX.width / 2;
  return Array.from({ length: count }, (_, i) => {
    const half = Math.min(HALF.first + i * HALF.step, HALF.max);
    const top = i * step;
    const bottom = Math.min(top + step * (1 + OVERLAP), TREE_ART_BOX.height);
    return `M${x - half * TAPER} ${top.toFixed(2)}H${x + half * TAPER}L${x + half} ${bottom.toFixed(2)}H${x - half}Z`;
  });
}
