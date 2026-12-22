/**
 * New Year countdown HUD (MFW-147, backlog 17.22; constellation digits MFW-171, 17.34). The phase lengths live in
 * `newYearCountdownConfig`; these are the HUD's own DRAFT values (spec silent; owner reviews from screenshots).
 */
export const COUNTDOWN_HUD = Object.freeze({
  /** Each tick fires this late after the second boundary, so a timer that fires a hair early never shows the old second. */
  tickLateMs: 20,
  /** A changed digit's stars glide to the new shape in this time. */
  glideMs: 480,
  /** The gliding stars swell by this much half way (0 = not at all). */
  glideSwell: 0.35,
  /** Half a twinkle (bright → dim) of a digit's glow, and the delay between neighbouring digits. Off on LOW and under reduced motion. */
  twinkleMs: 2200,
  twinkleStaggerMs: 370,
  /** Midnight: one burst of the last digit's stars. */
  burstMs: 1600,
  burstStars: 28,
  /** How far the outer and the inner burst stars fly, and how far they sink, as fractions of the final digit's height. */
  burstReach: Object.freeze([1.1, 0.65] as const),
  burstFall: 0.1,
});

/** Digit heights (CSS lengths). A row that would not fit its column shrinks to it, so three-digit hours fit at 360 px. */
export const COUNTDOWN_DIGIT_HEIGHTS = Object.freeze({
  /** Stacked layout (below lg): the hours, and the minutes and seconds under them. */
  hours: "min(17dvh, 7.375rem)",
  minor: "min(8.5dvh, 4.125rem)",
  /** One row (lg and up, and everywhere in the shared world). */
  row: "min(16dvh, 6.5rem)",
  final: "min(27dvh, 11rem)",
  finalWide: "min(26dvh, 14rem)",
});

/** While customizing and sending, the visitor's own star needs the lower sky: the digits shrink by this. */
export const COUNTDOWN_COMPACT_SCALE = Object.freeze({ stacked: 0.66, row: 0.85 });

/** MFW-180: hours, minutes and seconds are a faint part of the sky (DRAFT). The final minute and the greeting are at full strength. */
export const COUNTDOWN_FAINT_OPACITY = 0.5;

/** Space between two groups (it holds the colon of two small stars), as a fraction of the digit height. */
export const COUNTDOWN_GROUP_GAP = 0.6;

/** Star radius, glow radius and line widths, in digit-box widths (the box is 1 wide and 1.6 tall). */
export interface DigitLook {
  readonly star: number;
  readonly glow: number;
  readonly line: number;
  readonly halo: number;
}
export const COUNTDOWN_DIGIT_LOOKS = Object.freeze({
  clock: Object.freeze({ star: 0.095, glow: 0.26, line: 0.034, halo: 0.115 }),
  final: Object.freeze({ star: 0.08, glow: 0.24, line: 0.026, halo: 0.09 }),
}) satisfies Readonly<Record<string, DigitLook>>;

/**
 * The veil behind the digits: the sky drawn again at `opacity`, so only the wish stars fade and no box shows (MFW-172). Its colours
 * come from NEW_YEAR_NIGHT_SKY: at the newest zone the sky between these heights above the ground (nightSkyVeil), higher up the
 * plain zenith colour.
 */
export const COUNTDOWN_VEIL = Object.freeze({
  opacity: 0.55,
  heights: Object.freeze([7.25, 5.5, 4.2, 2.75, 1.95, 1.6, 1.25] as const),
});
