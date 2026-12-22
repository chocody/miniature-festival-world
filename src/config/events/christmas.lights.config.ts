import type { LightPresetId } from "@/config/look.config";
import type { MatteMaterialSpec } from "@/config/scene.config";
import type { TreeLightWaveSpec } from "@/core/effects/treeLightWave";
import type { TreeGarlandSpec } from "@/core/world/treeLights";

/*
 * MFW-169 (backlog 16.47): fairy lights around the Christmas tree. Lengths are world units. Every value is DRAFT art (owner reviews
 * from the MFW-169 screenshots) unless marked technical. The bulb counts per tier are CHRISTMAS_TREE_LIGHT_TIERS (performance.config).
 */

/**
 * One garland per tier near its lower rim. It is pinned at the angles of the tier's lower ornament row and sags between them, so the
 * bulbs show in the gaps between ornaments. surfaceOffset keeps the wire off the 24-sided cone (technical).
 */
export const CHRISTMAS_TREE_GARLAND: TreeGarlandSpec = Object.freeze({ pinHeight: 0.14, sag: 0.055, surfaceOffset: 0.025 });

export const CHRISTMAS_TREE_WIRE = Object.freeze({
  width: 0.013,
  material: Object.freeze({ color: "#263B33", roughness: 1, metalness: 0, flatShading: false }) as MatteMaterialSpec,
});

const WARM_WHITE = "#FFE3B0";
const AMBER = "#FFBC5E";
const CORAL = "#FF8567";
/** Bulb colours along a garland; each tier starts `tierShift` bulbs further, so the colours never line up in columns. */
export const CHRISTMAS_TREE_BULB_COLORS: readonly string[] = Object.freeze([WARM_WHITE, AMBER, WARM_WHITE, AMBER, CORAL, WARM_WHITE, AMBER]);
export const CHRISTMAS_TREE_BULB_TIER_SHIFT = 3;

export const CHRISTMAS_TREE_BULB = Object.freeze({
  radius: 0.034,
  glowRadius: 0.17,
  /** Extra bulb and glow size at the crest of a wave (share of the radius). */
  waveGrow: 0.35,
  /** Glow added at the crest of a wave. */
  waveGlow: 0.55,
  /** How far a lit bulb's centre goes towards white. */
  hotCentre: 0.4,
  /** Glow left at the sides of the tree, where the bulbs bunch up on screen (share of the glow at the front). */
  sideGlow: 0.35,
  /** Tints the glow only, so a warm white bulb does not glow green on the foliage. */
  glowTint: "#FFC48A",
  /**
   * Shift towards the camera at the sides of the tree, so the cone does not cut the glow there; about 0 at the front, where an
   * ornament must cover the bulbs behind it (technical).
   */
  sideLift: 0.06,
  /** Caps the depth tilt of a light that is almost edge-on (technical). */
  minFacing: 0.3,
});

export interface TreeLightPresetLook {
  /** 1 = lit, 0 = a plain bulb. */
  readonly lit: number;
  readonly glow: number;
}
/** Lit at night, plain by day. */
export const CHRISTMAS_TREE_LIGHT_LOOK: Readonly<Record<LightPresetId, TreeLightPresetLook>> = Object.freeze({
  DAY: Object.freeze({ lit: 0, glow: 0 }),
  NIGHT: Object.freeze({ lit: 1, glow: 0.5 }),
});
/** A plain bulb is its own colour mixed with this glass tint. */
export const CHRISTMAS_TREE_PLAIN_BULB = Object.freeze({ tint: "#F3EDE0", mix: 0.35 });

/** The wave of a tap on the tree. leadLength / tailLength: how far the light reaches above and below the crest. */
export const CHRISTMAS_TREE_LIGHT_WAVE: TreeLightWaveSpec = Object.freeze({
  durationMs: 1_800,
  leadLength: 0.7,
  tailLength: 2.4,
  staticMs: 1_200,
  staticBoost: 0.6,
});

/** three.js names of the lights (test selectors). */
export const CHRISTMAS_TREE_LIGHT_NAMES = Object.freeze({ bulbs: "christmas-tree-bulbs", wire: "christmas-tree-light-wire" });
