/** MFW-141 literals mirror app constants (no src/ imports); tests/unit/new-year-send-e2e-fixtures.test.ts pins each one. */

/** = COORD_KEYS.PLANAR_ZONE, sorted: the exact keys of the sent coord (invariant A). */
export const NEW_YEAR_E2E_SEND_KEYS = Object.freeze(["mode", "u", "v"] as const);
/** = NEW_YEAR_COPY.ritual.releaseButton */
export const E2E_NEW_YEAR_SEND_BUTTON = "ส่งดาว";
/** = NEW_YEAR_COPY.customizer.done = NEW_YEAR_COPY.wish.submit */
export const E2E_NEW_YEAR_NEXT = "ถัดไป";
/** = NEW_YEAR_COPY.wish.textLabel */
export const E2E_NEW_YEAR_WISH_TEXT_LABEL = "คำอธิษฐานหรือคำอวยพร";
/** = NEW_YEAR_SEND_GHOST_NAME */
export const E2E_NEW_YEAR_SEND_GHOST_NAME = "new-year-send-ghost";
/** = SEND_GHOST_USERDATA_KEY */
export const E2E_NEW_YEAR_SEND_GHOST_KEY = "sendGhost";
/** = FlickVerdict "FLICK_UP" (written to data-send-gesture) */
export const E2E_NEW_YEAR_FLICK_UP = "FLICK_UP";
/** Technical (test only): the classic star GLB of the ghost loads on SwiftShader within this (= the stars-ready wait). */
export const E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS = 20_000;

/** = HANG_MOTION_PHASES (MFW-142: the New Year star flight reuses the MFW-108 motion machine): the values of the scene's data-star-motion. */
export const NEW_YEAR_E2E_STAR_MOTION_PHASES = ["idle", "flight", "move", "swing", "rest"] as const;
/** = NEW_YEAR_STAR_SPARKLE_NAME */
export const E2E_NEW_YEAR_STAR_SPARKLE_NAME = "new-year-star-sparkle";
