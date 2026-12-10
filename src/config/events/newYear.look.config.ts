import {
  LIGHT_PRESETS,
  LOOK_PALETTE,
  type LightPresetId,
  type SceneLightPresetSpec,
} from "@/config/look.config";
import type { MatteMaterialSpec } from "@/config/scene.config";

/*
 * MFW-135 (story 17.10): the New Year night look — the NIGHT-only light preset, the palette, the matte materials of the snow-free
 * plaza, the clay "2027" on its plinth and the sky backdrop. Three-free and React-free. Colours are DRAFT art (owner reviews them
 * from the PR screenshots, docs/follow-ups.md) unless marked technical.
 */

/** N6: New Year is night only (moved here from newYear.hero.config.ts in MFW-135). */
export const NEW_YEAR_LIGHT_PRESET: LightPresetId = "NIGHT";

/** New Year palette. Canonical uppercase #RRGGBB. DRAFT. */
export const NEW_YEAR_PALETTE = Object.freeze({
  plazaStone: LOOK_PALETTE.stone, // the snow-free plaza ground
  ringPath: LOOK_PALETTE.wallCream, // the ring path around the sculpture
  plinth: LOOK_PALETTE.woodLight,
  clay: LOOK_PALETTE.roofTerracotta, // the "2027" bars
  skyHorizon: "#5B5A8A", // gradient bottom row
  skyMid: "#3B4A78", // gradient middle row
  skyZenith: LOOK_PALETTE.nightSky, // gradient top row (= the canvas background)
  backgroundStar: LOOK_PALETTE.flameCore,
});

/** The one New Year light: the Loy NIGHT preset's background, hemisphere, ambient and key (no new light numbers). */
export const NEW_YEAR_NIGHT_LIGHT: Readonly<SceneLightPresetSpec> = Object.freeze({
  background: LIGHT_PRESETS.NIGHT.background,
  hemisphere: LIGHT_PRESETS.NIGHT.hemisphere,
  ambient: LIGHT_PRESETS.NIGHT.ambient,
  key: LIGHT_PRESETS.NIGHT.key,
});

/** SceneLightRig `presets`. The DAY key exists only to satisfy the rig's type; New Year never shows DAY. */
export const NEW_YEAR_LIGHT_PRESETS: Readonly<Record<LightPresetId, Readonly<SceneLightPresetSpec>>> = Object.freeze({
  DAY: NEW_YEAR_NIGHT_LIGHT,
  NIGHT: NEW_YEAR_NIGHT_LIGHT,
});

const matte = (color: string): MatteMaterialSpec => Object.freeze({ color, roughness: 1, metalness: 0, flatShading: false });

/** Plaza ground material. DRAFT colour. */
export const NEW_YEAR_PLAZA_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.plazaStone);
/** Ring path material. DRAFT colour. */
export const NEW_YEAR_RING_PATH_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.ringPath);
/** Sculpture plinth material. DRAFT colour. */
export const NEW_YEAR_PLINTH_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.plinth);
/** Clay "2027" material. DRAFT colour. */
export const NEW_YEAR_CLAY_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.clay);

/** Sky gradient: white times the geometry's vertex colours (the design-body vertex-colour program variant; technical). */
export const NEW_YEAR_SKY_GRADIENT_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: "#FFFFFF",
  roughness: 1,
  metalness: 0,
  flatShading: false,
  vertexColors: true,
});

/** Background stars: self-lit in their own colour. DRAFT colour. */
export const NEW_YEAR_BACKGROUND_STAR_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: NEW_YEAR_PALETTE.backgroundStar,
  roughness: 1,
  metalness: 0,
  flatShading: false,
  emissive: NEW_YEAR_PALETTE.backgroundStar,
  emissiveIntensity: 1,
});

/**
 * The snow-free night plaza: a stone disc (groundRadius, technical: NCAM3 proves it covers every framed view) with a ring path,
 * the annulus [radius − width, radius] at groundY + liftY. radius and ringPath.width are DRAFT (owner); the rest is technical.
 */
export const NEW_YEAR_PLAZA = Object.freeze({
  groundY: 0,
  groundRadius: 10,
  groundSegments: 48,
  radius: 2.6,
  ringPath: Object.freeze({ width: 0.35, liftY: 0.01, segments: 48 }),
});
