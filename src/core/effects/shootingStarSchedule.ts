/*
 * MFW-176 (backlog 17.36): when the next shooting star comes. Pure: the caller passes the time and the random source, and sets one timer
 * for `dueAtMs`. While the gate is closed nothing is due and nothing is saved up.
 */

export interface MsRange {
  readonly min: number;
  readonly max: number;
}

export interface ShootingStarTiming {
  readonly firstMs: MsRange;
  readonly gapMs: MsRange;
  readonly settleMs: number;
  readonly lateMs: number;
}

export interface ShootingStarSchedule {
  open: boolean;
  /** Epoch ms; NaN before the gate opened once. Only means something while open. */
  dueAtMs: number;
}

/** "wait": too early (a timer may fire early), or the wait began again after a long sleep. */
export type ShootingStarDue = "start" | "wait";

export const createShootingStarSchedule = (): ShootingStarSchedule => ({ open: false, dueAtMs: Number.NaN });

const within = (range: MsRange, random: () => number) => range.min + (range.max - range.min) * random();

/** Everything that must be quiet for a star to cross. The scene adds the hidden tab and its own camera flights. */
export interface ShootingStarGates {
  /** The shared world, with its scene, and nothing over it. */
  readonly exploring: boolean;
  /** The final minute and the show, live or replayed. */
  readonly showRunning: boolean;
  /** A popup, a wish bubble or the list of own stars. */
  readonly popupOpen: boolean;
  /** A wish is being fetched or flown to. */
  readonly wishOnItsWay: boolean;
  readonly reducedMotion: boolean;
}

export function isShootingStarAllowed(g: ShootingStarGates): boolean {
  return g.exploring && !g.showRunning && !g.popupOpen && !g.wishOnItsWay && !g.reducedMotion;
}

/** Opens or closes the gate. Opening never brings a star at once: a due time that passed meanwhile moves on. */
export function setShootingStarGate(s: ShootingStarSchedule, open: boolean, nowMs: number, random: () => number, t: ShootingStarTiming): void {
  if (s.open === open) return;
  s.open = open;
  if (!open) return;
  if (Number.isNaN(s.dueAtMs)) s.dueAtMs = nowMs + within(t.firstMs, random);
  // The upper bound only matters when the device clock was set back.
  else s.dueAtMs = Math.min(Math.max(s.dueAtMs, nowMs + t.settleMs), nowMs + t.gapMs.max);
}

/** The timer fired: may a star start now? */
export function shootingStarDue(s: ShootingStarSchedule, nowMs: number, random: () => number, t: ShootingStarTiming): ShootingStarDue {
  if (!s.open || nowMs < s.dueAtMs) return "wait";
  if (nowMs - s.dueAtMs <= t.lateMs) return "start";
  s.dueAtMs = nowMs + within(t.firstMs, random);
  return "wait";
}

/** A star set off: the next one comes a gap later. */
export function shootingStarStarted(s: ShootingStarSchedule, nowMs: number, random: () => number, t: ShootingStarTiming): void {
  s.dueAtMs = nowMs + within(t.gapMs, random);
}

/** No room, or the camera was busy: tried again soon. */
export function shootingStarSkipped(s: ShootingStarSchedule, nowMs: number, t: ShootingStarTiming): void {
  s.dueAtMs = nowMs + t.settleMs;
}
