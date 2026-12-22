import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_FIREWORK_SHOW } from "@/config/events/newYear.fx.config";
import type { RenderTier } from "@/config/performance.config";
import { fireworkDurationMs } from "./reactionCurves";

/*
 * MFW-148 (story 17-23): the midnight firework show. Pure and allocation-free: every value comes from the tier and the time since
 * midnight, so every device shows the same launches, and whoever joins late (or returns to the tab) joins in progress. Not in the
 * effects barrel: only the New Year scene needs it.
 */

/** One launch of the show. Render-time only, never persisted. */
export interface FireworkShowLaunch {
  /** Position in the show, from 0. */
  index: number;
  /** Launch time, ms after midnight. */
  atMs: number;
  /** Launchpad (0 = leftmost). */
  pad: number;
  /** Start colour in FIREWORK_LOOK.palette (the drawing wraps it). */
  paletteIndex: number;
  /** World units from the pad to the burst. */
  burstHeight: number;
}

export function createFireworkShowLaunch(): FireworkShowLaunch {
  return { index: -1, atMs: 0, pad: 0, paletteIndex: 0, burstHeight: 0 };
}

const SHOW = NEW_YEAR_FIREWORK_SHOW;

/** How many fireworks a tier launches: the last one ends within the show. */
export function fireworkShowLaunchCount(tier: RenderTier): number {
  return Math.floor((newYearCountdownConfig.showMs - fireworkDurationMs(false)) / SHOW.intervalMs[tier]) + 1;
}

/** Launch `index` of a tier's show, into `out`. */
function writeFireworkShowLaunch(tier: RenderTier, index: number, out: FireworkShowLaunch): FireworkShowLaunch {
  out.index = index;
  out.atMs = index * SHOW.intervalMs[tier];
  out.pad = SHOW.padOrder[index % SHOW.padOrder.length];
  out.paletteIndex = index;
  out.burstHeight = SHOW.burstHeights[index % SHOW.burstHeights.length];
  return out;
}

/**
 * The newest launch at `phaseMs` (ms since midnight), into `out`. False when none is in the air: outside the show, in the short pause
 * after a burst, or for a phase that is not finite.
 */
export function fireworkShowSchedule(tier: RenderTier, phaseMs: number, out: FireworkShowLaunch): boolean {
  if (!(phaseMs >= 0 && phaseMs < newYearCountdownConfig.showMs)) return false;
  const index = Math.min(Math.floor(phaseMs / SHOW.intervalMs[tier]), fireworkShowLaunchCount(tier) - 1);
  writeFireworkShowLaunch(tier, index, out);
  return phaseMs - out.atMs < fireworkDurationMs(false);
}

/** A launch of the show is in the air or still to come: the scene keeps drawing frames. */
export function fireworkShowRunning(tier: RenderTier, phaseMs: number): boolean {
  const lastAtMs = (fireworkShowLaunchCount(tier) - 1) * SHOW.intervalMs[tier];
  return phaseMs >= 0 && phaseMs < lastAtMs + fireworkDurationMs(false);
}
