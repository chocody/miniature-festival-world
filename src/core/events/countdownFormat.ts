import type { CountdownParts, CountdownPhase, CountdownState } from "./countdown";

/** The countdown copy the HUD formats (matches EventCountdownCopy; kept structural so core never imports config). */
export interface CountdownTemplates {
  readonly chip: string;
  readonly finalMinute: string;
  readonly greeting: string;
}

/** Delay in ms (1..1000) from `serverNowMs` to the next whole second of that clock. */
export function msUntilNextSecond(serverNowMs: number): number {
  const into = ((serverNowMs % 1000) + 1000) % 1000;
  return 1000 - into;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

const SECONDS_PER_HOUR = 3600;

/**
 * MFW-168 (owner 2026-12-12: "ขอแค่จำนวนชมอย่างเดียวพอแล้ว"): the whole hours left, rounded up like the parts' seconds, so the
 * sky never shows 0 before the final minute (DRAFT rounding; spec silent).
 */
export function countdownHoursLeft(parts: CountdownParts): number {
  return Math.ceil(parts.totalSeconds / SECONDS_PER_HOUR);
}

/** Replaces every `{key}` that has a value; unknown placeholders stay as written. */
export function fillCountdownTemplate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** What the HUD draws in each phase; null = nothing. "show" keeps the greeting banner (spec silent; DRAFT). */
export type CountdownHudView = "chip" | "numerals" | "banner" | null;

export function countdownHudView(phase: CountdownPhase): CountdownHudView {
  switch (phase) {
    case "before":
      return "chip";
    case "final_minute":
      return "numerals";
    case "show":
    case "greeting":
      return "banner";
    case "after":
      return null;
  }
}

/**
 * The polite screen-reader text. It changes at most once a minute: the chip is read with hh:mm (seconds dropped), the
 * final minute once as it starts (its full length), the banner once. Null = say nothing.
 */
export function countdownAnnouncement(templates: CountdownTemplates, state: CountdownState, finalMinuteMs: number): string | null {
  const view = countdownHudView(state.phase);
  if (view === null) return null;
  if (view === "banner") return templates.greeting;
  if (view === "numerals") return fillCountdownTemplate(templates.finalMinute, { seconds: Math.round(finalMinuteMs / 1000) });
  // Whole minutes left, rounded up, so the text only changes on a minute boundary.
  const minutesLeft = Math.ceil(state.parts.totalSeconds / 60);
  const days = Math.floor(minutesLeft / 1440);
  const hours = Math.floor((minutesLeft % 1440) / 60);
  const minutes = minutesLeft % 60;
  return fillCountdownTemplate(templates.chip, { days, time: `${pad2(hours)}:${pad2(minutes)}` });
}
