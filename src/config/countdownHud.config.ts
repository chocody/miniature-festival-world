/**
 * New Year countdown HUD (MFW-147, backlog 17.22). The phase lengths live in `newYearCountdownConfig`; these are the HUD's
 * own DRAFT values (spec silent; owner reviews from screenshots, docs/follow-ups.md).
 */
export const COUNTDOWN_HUD = Object.freeze({
  /** Each tick fires this late after the second boundary, so a timer that fires a hair early never shows the old second. */
  tickLateMs: 20,
  /** One final-minute pulse (CSS `--animate-countdown-pulse`, globals.css), restarted every second; off under reduced motion. */
  pulseMs: 600,
});
