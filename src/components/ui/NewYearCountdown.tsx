"use client";

import { COUNTDOWN_HUD } from "@/config/countdownHud.config";
import type { EventCountdownCopy } from "@/config/events/eventCopy.config";
import { countdownState, type CountdownTimings } from "@/core/events/countdown";
import { countdownAnnouncement, countdownChipLines, countdownHudView } from "@/core/events/countdownFormat";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useCountdownNow } from "./useCountdownNow";
import { useServerClock } from "./useServerClock";

/**
 * Where the countdown floats. MFW-147 (owner 2026-12-10: "ข้างบนท้องฟ้า") put it in a small band at the top. MFW-165 (owner
 * 2026-12-11: "บนฟ้าควรเป็นเลขนับถอยหลังก่อนจะถึงวัน บนฟ้า") makes it the sky's centrepiece where the 2027 hung: centred, below
 * the HUD column and the zone navigator on phones (`max(28dvh, 11rem)`), and on md+ centred left of the side panel (w-96).
 * Never takes a touch. DRAFT layout (spec silent).
 */
export const NEW_YEAR_COUNTDOWN_CLASS =
  "pointer-events-none fixed top-[max(28dvh,11rem)] md:top-[18dvh] left-[max(var(--spacing-gutter),env(safe-area-inset-left))] right-[max(var(--spacing-gutter),env(safe-area-inset-right))] md:right-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))] flex flex-col items-center text-center text-sky-glow [text-shadow:0_0_12px_var(--color-sky-halo),0_1px_2px_rgb(0_0_0/0.45)]";

export interface NewYearCountdownProps {
  readonly copy: EventCountdownCopy;
  /** Epoch ms of midnight (Thai time); from page.tsx, so a rehearsal override reaches it. */
  readonly targetAtMs: number;
  readonly timings: CountdownTimings;
  /** Tests: device clock and fetch for the server-clock sync. */
  readonly now?: () => number;
  readonly fetch?: typeof fetch;
}

/**
 * New Year countdown HUD (MFW-147, backlog 17.22): the chip before the last minute, big numerals in it, the greeting
 * banner after midnight, nothing after the greeting. The visible text is aria-hidden; screen readers get a polite
 * region that changes at most once a minute. Reduced motion: no pulse or scaling.
 */
export function NewYearCountdown({ copy, targetAtMs, timings, now, fetch }: NewYearCountdownProps) {
  const clock = useServerClock({ fetch, now });
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const serverNowMs = useCountdownNow(clock.offsetMs, true, { now });
  const state = countdownState(serverNowMs, targetAtMs, timings);
  const view = countdownHudView(state.phase);
  const announcement = countdownAnnouncement(copy, state, timings.finalMinuteMs);
  // The live region re-renders every second; React leaves its text node alone unless the string changed.
  const lines = countdownChipLines(copy.chip, state.parts);

  return (
    <div
      data-testid="new-year-countdown"
      data-countdown-phase={state.phase}
      data-countdown-view={view ?? "none"}
      data-countdown-seconds={state.parts.totalSeconds}
      data-countdown-synced={clock.synced ? "true" : "false"}
      className={NEW_YEAR_COUNTDOWN_CLASS}
    >
      <p role="status" aria-live="polite" className="sr-only">
        {announcement ?? ""}
      </p>
      {view === "chip" && (
        <div aria-hidden="true" data-countdown-part="chip" className="flex flex-col items-center">
          <span className="text-[1.5rem] leading-[2rem] font-semibold md:text-[2rem] md:leading-[2.5rem]">{lines.lead}</span>
          <span className="text-[3.5rem] leading-[4rem] font-bold tabular-nums md:text-[6rem] md:leading-[6.5rem]">{lines.time}</span>
          <span className="text-title font-semibold md:text-[1.5rem] md:leading-[2rem]">{lines.tail}</span>
          <span className="text-body opacity-80">{copy.thaiTimeNote}</span>
        </div>
      )}
      {view === "numerals" && (
        <div aria-hidden="true" data-countdown-part="numerals" className="flex flex-col items-center">
          <span
            // Keyed by the second, so the pulse restarts on every tick.
            key={reducedMotion ? "still" : state.parts.totalSeconds}
            data-countdown-pulse={reducedMotion ? "off" : "on"}
            className="text-[7rem] leading-[7.5rem] font-bold tabular-nums text-sky-gold md:text-[10rem] md:leading-[10.5rem]"
            style={reducedMotion ? undefined : { animation: `countdown-pulse ${COUNTDOWN_HUD.pulseMs}ms ease-out` }}
          >
            {state.parts.totalSeconds}
          </span>
          <span className="text-body font-medium">{copy.thaiTimeNote}</span>
        </div>
      )}
      {view === "banner" && (
        <p
          aria-hidden="true"
          data-countdown-part="banner"
          className="text-[2.5rem] leading-[3rem] font-bold text-balance text-sky-gold md:text-[4rem] md:leading-[4.5rem]"
        >
          {copy.greeting}
        </p>
      )}
    </div>
  );
}
