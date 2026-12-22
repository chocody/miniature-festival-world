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
  // MFW-172: night tones. These two are albedos; the night light draws them as groundDrawn and a slightly lighter blue.
  plazaStone: "#7C7A92", // the snow-free plaza ground
  ringPath: "#91889C", // the ring path around the sculpture
  groundDrawn: "#404A7F", // what plazaStone looks like on screen (the foot of the near hills has the same colour)
  plinth: LOOK_PALETTE.woodLight,
  clay: LOOK_PALETTE.roofTerracotta, // the "2027" bars
  backgroundStar: "#A9A7C4", // small and faint: the wish stars stay the brightest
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

/** Plaza ground and ring path (MFW-172: one mesh): white times the geometry's vertex colours (technical). */
export const NEW_YEAR_GROUND_MATERIAL: MatteMaterialSpec = Object.freeze({ ...matte("#FFFFFF"), vertexColors: true });
/** Sculpture plinth material. DRAFT colour. */
export const NEW_YEAR_PLINTH_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.plinth);
/** Clay "2027" material. DRAFT colour. */
export const NEW_YEAR_CLAY_MATERIAL: MatteMaterialSpec = matte(NEW_YEAR_PALETTE.clay);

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
 * The snow-free night plaza: a stone disc (groundRadius, technical: NCAM3 proves it covers every framed view) with a ring path, the
 * annulus [radius − width, radius]. radius and ringPath.width are DRAFT (owner); the rest is technical. MFW-172: the disc is drawn
 * out to drawnRadius, so a view panned to the side of a wide screen still meets the hills on ground.
 */
export const NEW_YEAR_PLAZA = Object.freeze({
  groundY: 0,
  groundRadius: 10,
  drawnRadius: 14,
  radius: 2.6,
  ringPath: Object.freeze({ width: 0.35 }),
});
