import type { LightPresetId } from "../look.config";

/**
 * New Year customizer hero framing (MFW-140). All values are DRAFT (visual tuning, the spec is silent): the owner reviews them
 * from the PR screenshots (docs/follow-ups.md).
 *  - baseScale: hero radius in world units at zoom 1 (the model radius STAR_MODEL_RADIUS is 1).
 *  - cameraDistance: orthographic camera distance from the origin along +Z (between the near and far planes).
 *  - frameViewSize: the view-plane rectangle (world units) the framed zoom keeps visible.
 */
export const NEW_YEAR_HERO = Object.freeze({
  baseScale: 1.2,
  cameraDistance: 10,
  frameViewSize: Object.freeze({ width: 4.6, height: 7.6 }),
});

/** N6: New Year is night only. 17.10 moves this into newYear.look.config.ts. */
export const NEW_YEAR_LIGHT_PRESET: LightPresetId = "NIGHT";
