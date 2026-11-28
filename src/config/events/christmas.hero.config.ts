/**
 * Customizer hero ornament framing (MFW-106). Both values are DRAFT (visual tuning, spec silent): the owner reviews them from
 * the PR screenshots.
 *  - baseScale: hero radius in world units at zoom 1 (the model radius ORNAMENT_MODEL_RADIUS is 1).
 *  - distanceFraction: share of CHRISTMAS_CAMERA_DISTANCE from the focus toward the camera, on the view axis.
 */
export const CHRISTMAS_HERO = Object.freeze({ baseScale: 1, distanceFraction: 0.5 });
