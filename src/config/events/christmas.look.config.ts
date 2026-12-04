import {
  LIGHT_PRESETS,
  LOOK_PALETTE,
  type LightPresetId,
  type SceneLightPresetSpec,
} from "@/config/look.config";
import type { MatteMaterialSpec } from "@/config/scene.config";

/*
 * MFW-102 (plan L16 §16.16): the Christmas winter look — DAY / NIGHT light presets, the winter palette, the snow material and the
 * round snowy plaza with a ring path around the tree. The plaza and ring path are the DRAFT default of open-questions row 63 (D8).
 * Three-free and React-free; reuses the Loy look system (LightPresetId, SceneLightRig, DayNightSwitch, the lit matte program).
 * All colours and intensities are DRAFT art (owner reviews them from the PR screenshots) unless marked technical.
 */

/** Winter palette. Canonical uppercase #RRGGBB. DRAFT. */
export const CHRISTMAS_PALETTE = Object.freeze({
  snow: "#E6ECF0", // lit snow, cool white
  ringPath: LOOK_PALETTE.stone, // cleared stone path
  daySky: "#DCE6EE", // DAY background, pale winter haze
  daySkyFill: "#EEF2F6", // DAY hemisphere sky
  nightSky: LOOK_PALETTE.nightSky,
  nightSnowBounce: "#7F8FB5", // NIGHT hemisphere ground: moonlit snow bounce
});

function freezeSceneLightPreset(spec: SceneLightPresetSpec): Readonly<SceneLightPresetSpec> {
  Object.freeze(spec.hemisphere);
  Object.freeze(spec.ambient);
  Object.freeze(spec.key);
  return Object.freeze(spec);
}

/**
 * Winter DAY / NIGHT light presets (SceneLightRig `presets`). The key-light positions and shadows are the Loy ones (already frozen),
 * so the tree camera rig places the key light the same way for either rig. DRAFT.
 */
export const CHRISTMAS_LIGHT_PRESETS: Readonly<Record<LightPresetId, Readonly<SceneLightPresetSpec>>> = Object.freeze({
  DAY: freezeSceneLightPreset({
    background: CHRISTMAS_PALETTE.daySky,
    hemisphere: { skyColor: CHRISTMAS_PALETTE.daySkyFill, groundColor: CHRISTMAS_PALETTE.snow, intensity: 1.3 },
    ambient: { color: "#FFFFFF", intensity: 0.35 },
    key: {
      color: LIGHT_PRESETS.DAY.key.color,
      intensity: 1.8,
      position: LIGHT_PRESETS.DAY.key.position,
      shadow: LIGHT_PRESETS.DAY.key.shadow,
    },
  }),
  NIGHT: freezeSceneLightPreset({
    background: CHRISTMAS_PALETTE.nightSky,
    hemisphere: {
      skyColor: LIGHT_PRESETS.NIGHT.hemisphere.skyColor,
      groundColor: CHRISTMAS_PALETTE.nightSnowBounce,
      intensity: 1.2,
    },
    ambient: { color: LIGHT_PRESETS.NIGHT.ambient.color, intensity: 0.4 },
    key: {
      color: LIGHT_PRESETS.NIGHT.key.color,
      intensity: 1.1,
      position: LIGHT_PRESETS.NIGHT.key.position,
      shadow: LIGHT_PRESETS.NIGHT.key.shadow,
    },
  }),
});

/** The snow material of the ground (the plaza and the snow around it). DRAFT colour. */
export const CHRISTMAS_SNOW_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: CHRISTMAS_PALETTE.snow,
  roughness: 1,
  metalness: 0,
  flatShading: false,
});

/** The ring path material (cleared stone). DRAFT colour. */
export const CHRISTMAS_RING_PATH_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: CHRISTMAS_PALETTE.ringPath,
  roughness: 1,
  metalness: 0,
  flatShading: false,
});

export interface ChristmasPlazaLook {
  readonly radius: number;
  readonly ringPath: {
    readonly width: number;
    readonly liftY: number;
    readonly segments: number;
    readonly material: MatteMaterialSpec;
  };
}

/**
 * The round snowy plaza (row 63 / D8 DRAFT default): the snow disc inside the ring path. The ring path is the annulus
 * [radius − width, radius], centred on the tree axis at groundY + liftY. The 16.19 village sits outside `radius`.
 * radius and width are DRAFT (owner); liftY and segments are technical. Orthographic depth is linear, so a lift of 0.01 cannot
 * z-fight with the ground and no polygon offset is needed.
 */
export const CHRISTMAS_PLAZA: ChristmasPlazaLook = Object.freeze({
  radius: 3.1,
  ringPath: Object.freeze({ width: 0.5, liftY: 0.01, segments: 48, material: CHRISTMAS_RING_PATH_MATERIAL }),
});

/**
 * Technical guard (lead, not a product number): the brightest lit snow (normal up, Lambert estimate) stays ≤ this. three's PBR
 * Neutral tone mapping is linear up to StartCompression = 0.8 − 0.04; above that lit snow flattens to white (same derivation as
 * CANDLE_MAX_PEAK_RADIANCE).
 */
export const CHRISTMAS_SNOW_MAX_LIT_LUMINANCE = 0.76;
