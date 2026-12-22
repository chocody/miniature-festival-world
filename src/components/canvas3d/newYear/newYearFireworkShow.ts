import { NEW_YEAR_FIREWORK_SHOW } from "@/config/events/newYear.fx.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { RenderTier } from "@/config/performance.config";
import type { WorldXZ } from "@/core/coordinates";
import type { FireworkState, ObjectPool, PooledEntry } from "@/core/effects";
import {
  createFireworkShowLaunch,
  fireworkShowRunning,
  fireworkShowSchedule,
  type FireworkShowLaunch,
} from "@/core/effects/fireworkShow";
import { NEW_YEAR_FIREWORK_BASE_Y, NEW_YEAR_LAUNCHPAD_POINTS } from "./newYearPlazaFx";

/*
 * MFW-148 (story 17-23): runs the midnight show on the pooled fireworks of the plaza effects. Its only time input is the time since
 * midnight, so any clock can drive it. Render-time only: nothing here is stored (invariant A).
 */

export interface FireworkShowState {
  /** The last launch of this tier's show that has left; -1 = none. */
  lastIndex: number;
  launches: number;
  readonly due: FireworkShowLaunch;
  /** The still bursts (reduced motion); empty in the moving show. */
  readonly still: PooledEntry<FireworkState>[];
}

export function createFireworkShowState(): FireworkShowState {
  return { lastIndex: -1, launches: 0, due: createFireworkShowLaunch(), still: [] };
}

/** Launches at a plaza point; false = refused (the flash limit), tried again on the next frame. */
export type LaunchShowFirework = (at: WorldXZ, paletteIndex: number, burstHeight: number, dueAtMs: number) => boolean;

/**
 * One frame of the moving show: launches the newest due firework once, `skyLift` higher than at the plaza, so it bursts in the sky the
 * visitor is looking at. Returns true while the show still needs frames. Allocation-free.
 */
export function stepFireworkShow(
  state: FireworkShowState,
  tier: RenderTier,
  phaseMs: number,
  nowMs: number,
  skyLift: number,
  launch: LaunchShowFirework,
): boolean {
  const { due } = state;
  if (fireworkShowSchedule(tier, phaseMs, due) && due.index > state.lastIndex) {
    const dueAtMs = nowMs - (phaseMs - due.atMs);
    if (launch(NEW_YEAR_LAUNCHPAD_POINTS[due.pad], due.paletteIndex, due.burstHeight + skyLift, dueAtMs)) {
      state.lastIndex = due.index;
      state.launches += 1;
    }
  }
  return fireworkShowRunning(tier, phaseMs);
}

const STILL = NEW_YEAR_FIREWORK_SHOW.still;

/** Starts the count of a show. `still` (reduced motion): a few fireworks stand still in the sky until the show ends. */
export function beginFireworkShow(state: FireworkShowState, pool: ObjectPool<FireworkState>, nowMs: number, still: boolean): void {
  state.lastIndex = -1;
  if (!still) return;
  pool.releaseAll();
  for (let i = 0; i < Math.min(pool.capacity, STILL.bursts.length); i++) {
    const burst = STILL.bursts[i];
    const at = NEW_YEAR_LAUNCHPAD_POINTS[burst.pad];
    const entry = pool.acquire(nowMs);
    entry.state.x = at.x;
    entry.state.y = NEW_YEAR_FIREWORK_BASE_Y;
    entry.state.z = at.z;
    entry.state.paletteIndex = burst.paletteIndex;
    entry.state.burstHeight = burst.burstHeight;
    entry.state.stillAgeMs = STILL.ageMs;
    state.still.push(entry);
  }
}

/** Ends a show at any moment: no firework is left in the sky. */
export function endFireworkShow(state: FireworkShowState, pool: ObjectPool<FireworkState>): void {
  state.still.length = 0;
  pool.releaseAll();
}

/** Puts the still bursts in the sky zone nearest to the view, so a visitor higher up sees them too. Allocation-free. */
export function placeStillShow(state: FireworkShowState, skyLift: number): void {
  const zoneLift = Math.round(skyLift / NEW_YEAR_SKY.rowPitch) * NEW_YEAR_SKY.rowPitch;
  for (let i = 0; i < state.still.length; i++) {
    state.still[i].state.burstHeight = STILL.bursts[i].burstHeight + zoneLift;
  }
}
