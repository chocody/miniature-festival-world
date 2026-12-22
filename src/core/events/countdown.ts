/** Countdown phases and whole-second parts (MFW-146). Pure epoch-ms arithmetic: no Date, no Intl, no time zone. */
export type CountdownPhase = "before" | "final_minute" | "show" | "greeting" | "after";

/** What the scene follows (MFW-148): one phase, and when its midnight falls on the device clock (the target minus the server offset). */
export interface CountdownShow {
  readonly phase: CountdownPhase;
  readonly midnightAtMs: number;
}

/** MFW-148: when the firework show began on the device clock; null outside the show phase. */
export function fireworkShowStart(show: CountdownShow | null): number | null {
  return show?.phase === "show" ? show.midnightAtMs : null;
}

/** MFW-172: midnight has come and the greeting still runs (the "2027" sign is lit). */
export function isCountdownCelebration(phase: CountdownPhase | null): boolean {
  return phase === "show" || phase === "greeting";
}

export interface CountdownConfig {
  /** ISO-8601 with an explicit offset. */
  readonly countdownTargetAt: string;
  /** Length of final_minute, ending at the target. */
  readonly finalMinuteMs: number;
  /** Length of show, starting at the target. */
  readonly showMs: number;
  /** Greeting ends this long after the target (> showMs). */
  readonly greetingEndMs: number;
}

export type CountdownTimings = Pick<CountdownConfig, "finalMinuteMs" | "showMs" | "greetingEndMs">;

export interface CountdownParts {
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly totalSeconds: number;
}

export interface CountdownState {
  readonly phase: CountdownPhase;
  readonly remainingMs: number;
  readonly parts: CountdownParts;
}

/** Whole-second parts, rounded up (ceil), never negative, never -0. */
export function countdownParts(remainingMs: number): CountdownParts {
  const totalSeconds = Math.max(0, Math.ceil(Math.max(0, remainingMs) / 1000));
  return {
    days: Math.max(0, Math.floor(totalSeconds / 86_400)),
    hours: Math.max(0, Math.floor((totalSeconds % 86_400) / 3600)),
    minutes: Math.max(0, Math.floor((totalSeconds % 3600) / 60)),
    seconds: Math.max(0, totalSeconds % 60),
    totalSeconds,
  };
}

export function countdownState(nowMs: number, targetAtMs: number, timings: CountdownTimings): CountdownState {
  if (!Number.isFinite(nowMs) || !Number.isFinite(targetAtMs)) {
    throw new RangeError("countdownState needs finite nowMs and targetAtMs");
  }
  const r = targetAtMs - nowMs;
  const d = nowMs - targetAtMs;
  let phase: CountdownPhase;
  if (r > timings.finalMinuteMs) phase = "before";
  else if (r > 0) phase = "final_minute";
  else if (d < timings.showMs) phase = "show";
  else if (d < timings.greetingEndMs) phase = "greeting";
  else phase = "after";
  const remainingMs = Math.max(0, r);
  return { phase, remainingMs, parts: countdownParts(remainingMs) };
}
