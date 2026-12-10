/**
 * The loading screen (MFW-162). DRAFT timings (the spec is silent): the owner can tune them here.
 * - quietMs: once the scene has mounted, no model file may be downloading for this long before the screen hides (the canvas
 *   requests its files in the first frames after mount).
 * - maxMs: hard cap from mount; the screen hides even if something is still downloading (slow network, stuck file).
 * - fadeMs: the fade-out (an instant cut under reduced motion).
 * - greetingRotateMs: how long each greeting stays.
 */
export const LOADING_SCREEN_TIMINGS = Object.freeze({
  quietMs: 500,
  maxMs: 15_000,
  fadeMs: 400,
  greetingRotateMs: 3_500,
});
