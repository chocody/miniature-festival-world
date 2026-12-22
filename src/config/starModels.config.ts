import {
  CHRISTMAS_MODEL_ASSET_BUDGET,
  ORNAMENT_DESIGN_BODY_MATERIAL,
  ORNAMENT_DESIGN_THUMBNAIL_MAX_BYTES,
  ORNAMENT_DESIGN_THUMBNAIL_PX,
  ORNAMENT_HERO_LOD,
  ORNAMENT_LODS,
  ORNAMENT_MAX_TRIANGLES_BY_LOD,
  ORNAMENT_MODEL_RADIUS,
  type OrnamentDesignSource,
  type OrnamentLod,
} from "./ornamentModels.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "./starDesigns.config";

/**
 * New Year wish-star models (MFW-139, backlog 17.14; docs/design/models.md §14). Three-free. star_classic_01 is the owner's
 * star_01 through the 16.15 pipeline (scripts/new-year-models.mjs, recoloured gold); star_sparkle_01 and star_comet_01 are
 * built at runtime by src/core/customization/starMeshData.ts. Every art value here is DRAFT (owner review, open question 86).
 */
export const STAR_LODS = ORNAMENT_LODS;
export type StarLod = OrnamentLod;

/** DRAFT 4000 / 400 / 100 (the ornament guards) until 17.13 sets star numbers. */
export const STAR_MAX_TRIANGLES_BY_LOD = ORNAMENT_MAX_TRIANGLES_BY_LOD;

/** Guards on the committed star GLBs (the ornament budget). */
export const STAR_MODEL_ASSET_BUDGET = CHRISTMAS_MODEL_ASSET_BUDGET;

/** Model-local bounding radius about the bbox centre (1 = the pipeline MODEL_RADIUS). */
export const STAR_MODEL_RADIUS = ORNAMENT_MODEL_RADIUS;

/** Served from public/models/new-year (the committed outputs of scripts/new-year-models.mjs). */
export const STAR_MODEL_PUBLIC_PATH = "/models/new-year";

/** The one vertex-colour design-body material per canvas (one program with the krathong and ornament designs). */
export const STAR_DESIGN_BODY_MATERIAL = ORNAMENT_DESIGN_BODY_MATERIAL;

/** MFW-178: how a star shines at night: its colours times `brightness`, plus a light of its own. */
export interface StarGlowSpec {
  readonly brightness: number;
  readonly emissive: string;
  readonly emissiveIntensity: number;
}

/** Where a star design's geometry comes from: a committed glb, or the procedural builder. fallbackColor = main colour. */
export type StarDesignSource = OrnamentDesignSource | Readonly<{ kind: "procedural"; fallbackColor: string }>;

/** A rounded ("pillow") star. Ratios are relative to a tip radius of 1; firstTipDeg is in the XY plane from +X counter-clockwise. */
export interface PillowStarShape {
  readonly points: number;
  readonly innerRatio: number;
  readonly depthRatio: number;
  readonly firstTipDeg: number;
}

export interface PillowStarDetail {
  readonly edgeSegments: number;
  readonly rings: number;
}

/** A comet tail cone from the head centre. directionDeg is in the XY plane from +X counter-clockwise. */
export interface CometTailShape {
  readonly lengthRatio: number;
  readonly radiusRatio: number;
  readonly directionDeg: number;
  readonly color: string;
}

export interface CometTailDetail {
  readonly segments: number;
  readonly rings: number;
}

export type StarShapeSpec =
  | Readonly<{ kind: "pillow"; color: string; star: PillowStarShape; detail: Readonly<Record<StarLod, PillowStarDetail>> }>
  | Readonly<{
      kind: "comet";
      color: string;
      star: PillowStarShape;
      detail: Readonly<Record<StarLod, PillowStarDetail>>;
      tail: CometTailShape;
      tailDetail: Readonly<Record<StarLod, CometTailDetail>>;
    }>;

/** DRAFT colours: the MFW-76 marigold yellow (classic), look flowerYellow (sparkle) and flowerCream (comet head). */
export const STAR_DESIGN_SOURCES: Readonly<Record<StarDesignId, StarDesignSource>> = Object.freeze({
  star_classic_01: Object.freeze({ kind: "glb", fallbackColor: "#DDAC56" }),
  star_sparkle_01: Object.freeze({ kind: "procedural", fallbackColor: "#F2D585" }),
  star_comet_01: Object.freeze({ kind: "procedural", fallbackColor: "#EBDFC4" }),
});

export function starDesignSource(design: StarDesignId): StarDesignSource {
  return STAR_DESIGN_SOURCES[design];
}

/** STAR_DESIGN_IDS with a glb source, in the same order. */
export const STAR_GLB_DESIGN_IDS: readonly StarDesignId[] = Object.freeze(
  STAR_DESIGN_IDS.filter((id) => starDesignSource(id).kind === "glb"),
);

/** STAR_DESIGN_IDS with a procedural source, in the same order. */
export const STAR_PROCEDURAL_DESIGN_IDS: readonly StarDesignId[] = Object.freeze(
  STAR_DESIGN_IDS.filter((id) => starDesignSource(id).kind === "procedural"),
);

/** URL of a glb design at one LOD; null for a procedural design (nothing to fetch). */
export function starDesignUrl(design: StarDesignId, lod: StarLod): string | null {
  return starDesignSource(design).kind === "glb" ? `${STAR_MODEL_PUBLIC_PATH}/${design}.${lod}.glb` : null;
}

/** Design picker thumbnails: static PNGs cropped from the MFW-139 NIGHT hero renders by scripts/star-model-shots.mjs. */
export const STAR_DESIGN_THUMBNAIL_PUBLIC_PATH = "/ui/star-designs";

export function starDesignThumbnailUrl(design: StarDesignId): string {
  return `${STAR_DESIGN_THUMBNAIL_PUBLIC_PATH}/${design}.png`;
}

/** PNG edge of a thumbnail (same as the ornament design thumbnails). */
export const STAR_DESIGN_THUMBNAIL_PX = ORNAMENT_DESIGN_THUMBNAIL_PX;

/** Most bytes one thumbnail file may have (same guard as the ornament design thumbnails). */
export const STAR_DESIGN_THUMBNAIL_MAX_BYTES = ORNAMENT_DESIGN_THUMBNAIL_MAX_BYTES;

/**
 * DRAFT shapes of the procedural designs. Triangles per LOD (full / medium / low): sparkle 1920 / 160 / 48, comet
 * 1512 / 168 / 84. The comet tail points to 270° (down): stars are flicked upward.
 */
export const STAR_PROCEDURAL_SHAPES: Readonly<Partial<Record<StarDesignId, StarShapeSpec>>> = Object.freeze({
  star_sparkle_01: Object.freeze({
    kind: "pillow",
    color: "#F2D585",
    star: Object.freeze({ points: 4, innerRatio: 0.3, depthRatio: 0.25, firstTipDeg: 90 }),
    detail: Object.freeze({
      full: Object.freeze({ edgeSegments: 8, rings: 8 }),
      medium: Object.freeze({ edgeSegments: 2, rings: 3 }),
      low: Object.freeze({ edgeSegments: 1, rings: 2 }),
    }),
  }),
  star_comet_01: Object.freeze({
    kind: "comet",
    color: "#EBDFC4",
    star: Object.freeze({ points: 5, innerRatio: 0.5, depthRatio: 0.3, firstTipDeg: 90 }),
    detail: Object.freeze({
      full: Object.freeze({ edgeSegments: 6, rings: 6 }),
      medium: Object.freeze({ edgeSegments: 2, rings: 2 }),
      low: Object.freeze({ edgeSegments: 1, rings: 2 }),
    }),
    tail: Object.freeze({ lengthRatio: 1.8, radiusRatio: 0.3, directionDeg: 270, color: "#ACC3C7" }),
    tailDetail: Object.freeze({
      full: Object.freeze({ segments: 16, rings: 6 }),
      medium: Object.freeze({ segments: 8, rings: 3 }),
      low: Object.freeze({ segments: 6, rings: 2 }),
    }),
  }),
});

/** MFW-140: the customizer hero is always the full LOD (the ornament hero LOD). */
export const STAR_HERO_LOD: StarLod = ORNAMENT_HERO_LOD;
