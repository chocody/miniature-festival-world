import { LIVING_WORLD_TIERS, type RenderTier } from "@/config/performance.config";
import { STAR_MODEL_RADIUS, type StarGlowSpec, type StarLod } from "@/config/starModels.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { SKY_STAR_HIT_RADIUS } from "./newYear.sky.config";

/*
 * MFW-138 (story 17.13): the wish stars of the streamed New Year sky zones, one InstancedMesh per star design across the zones.
 * Three-free and React-free. Lengths are world units, times ms. DRAFT (owner reviews from the PR screenshots, docs/follow-ups.md)
 * unless marked technical.
 */

export interface NewYearStarTier {
  /** LOD of the drawn star designs. */
  readonly lod: StarLod;
  /** Most sky zones that draw stars at once (odd; skyStarZones uses r = floor((max - 1) / 2)). */
  readonly renderedZoneMax: number;
  /** Slow scale twinkle (static under reduced motion either way). */
  readonly twinkle: boolean;
  /** Idle-redraw cadence registered while the twinkle runs in WORLD_EXPLORE; null = never. */
  readonly idleRedrawIntervalMs: number | null;
}

/**
 * Wish stars per tier. DRAFT (open questions Q3-Q5 of MFW-138): 5 zones with stars on HIGH / MEDIUM and 1 on LOW (the Christmas
 * owner fix, open-questions row 64); medium LOD on HIGH / MEDIUM, low on LOW, no star shadows; twinkle on HIGH / MEDIUM only,
 * redrawn at the living-world cadence (50 / 67 ms) in the world view only.
 */
export const NEW_YEAR_STAR_TIERS: Readonly<Record<RenderTier, Readonly<NewYearStarTier>>> = Object.freeze({
  HIGH: Object.freeze({
    lod: "medium",
    renderedZoneMax: 5,
    twinkle: true,
    idleRedrawIntervalMs: LIVING_WORLD_TIERS.HIGH.idleRedrawIntervalMs,
  }),
  MEDIUM: Object.freeze({
    lod: "medium",
    renderedZoneMax: 5,
    twinkle: true,
    idleRedrawIntervalMs: LIVING_WORLD_TIERS.MEDIUM.idleRedrawIntervalMs,
  }),
  LOW: Object.freeze({ lod: "low", renderedZoneMax: 1, twinkle: false, idleRedrawIntervalMs: null }),
});

/** Instances of each design batch: one design may fill every slot of every star zone (400). Technical. */
export const STAR_BATCH_CAPACITY = Math.max(...Object.values(NEW_YEAR_STAR_TIERS).map((t) => t.renderedZoneMax)) * ZONE_ITEM_CAP;

/**
 * World bounding radius of one sky star of size 1. DRAFT (MFW-178, owner: "เป็นดาวดวงเล็กๆ"): 45 % of the hit radius, which keeps the
 * 44 px touch target around the small star.
 */
export const SKY_STAR_WORLD_RADIUS = SKY_STAR_HIT_RADIUS * 0.45;

/** MFW-178: each star keeps its own size, a factor of the radius above (skyStarSize). DRAFT. */
export const STAR_SIZE_RANGE = Object.freeze({ min: 0.8, max: 1.25 });

/** Uniform instance scale of a sky star at rest (world radius / model radius). */
export const SKY_STAR_WORLD_SCALE = SKY_STAR_WORLD_RADIUS / STAR_MODEL_RADIUS;

/** MFW-178: the shine of the wish stars, so a small star reads as a light in the night and not as a brown shape. DRAFT. */
export const SKY_STAR_GLOW: StarGlowSpec = Object.freeze({ brightness: 1.7, emissive: "#FFDFA0", emissiveIntensity: 0.3 });

export interface StarTwinkleSpec {
  /** One full shrink-and-return cycle. */
  readonly periodMs: number;
  /** Smallest scale factor of the cycle (0 < minScale < 1); the rest scale is 1. */
  readonly minScale: number;
}

/** The twinkle. DRAFT (Q2): the MFW-50 mote pulse values (2 300 ms, down to 0.55), written as literals. */
export const STAR_TWINKLE: StarTwinkleSpec = Object.freeze({ periodMs: 2_300, minScale: 0.55 });

/** Golden-ratio step that scatters the twinkle phases of neighbouring slots. Technical. */
export const STAR_TWINKLE_PHASE_STEP = (Math.sqrt(5) - 1) / 2;
