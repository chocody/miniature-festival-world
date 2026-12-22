"use client";

import { Fragment, type CSSProperties } from "react";
import {
  COUNTDOWN_COMPACT_SCALE,
  COUNTDOWN_DIGIT_HEIGHTS,
  COUNTDOWN_DIGIT_LOOKS,
  COUNTDOWN_GROUP_GAP,
  COUNTDOWN_HUD,
  COUNTDOWN_VEIL,
} from "@/config/countdownHud.config";
import type { EventCountdownCopy } from "@/config/events/eventCopy.config";
import { countdownState, type CountdownTimings } from "@/core/events/countdown";
import { countdownClock, DIGIT_ADVANCE, DIGIT_BOX_HEIGHT, DIGIT_SHAPES, digitRowRatio, splitDigits } from "@/core/events/countdownDigits";
import { countdownAnnouncement, countdownHudView } from "@/core/events/countdownFormat";
import { useDeviceStore } from "@/store/useDeviceStore";
import { StarDigit, StarGlowDefs } from "./StarDigit";
import { useCountdownNow } from "./useCountdownNow";
import { useServerClock } from "./useServerClock";

/**
 * Where the countdown floats (MFW-147, MFW-165, MFW-171): the sky's centrepiece, a size container its digits fit into. It never
 * takes a touch. DRAFT layout (spec silent). Up to xl it starts right of the zone navigator while that shows (60 px wide; more when it
 * shows a message), and from md it ends left of the side panel (w-96). From xl it keeps the panel's width free on both sides, so it is
 * centred over the 2027 sign. While customizing and sending it moves up and shrinks, for the visitor's star is below it; landscape
 * phones use the same high place.
 */
export const NEW_YEAR_COUNTDOWN_CLASS = [
  "pointer-events-none fixed @container flex flex-col items-center text-center text-sky-glow",
  "[text-shadow:0_0_12px_var(--color-sky-halo),0_1px_2px_rgb(0_0_0/0.45)]",
  "top-[max(18dvh,calc(max(var(--spacing-gutter),env(safe-area-inset-top))+6.5rem))] left-[max(var(--spacing-gutter),env(safe-area-inset-left))] right-[max(var(--spacing-gutter),env(safe-area-inset-right))]",
  "max-xl:[[data-overlay-slot=top]:has(nav:not([hidden]))~&]:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-left))+6.5rem+2*var(--spacing-gutter))]",
  "max-xl:[[data-overlay-slot=top]:has(nav:not([hidden])_p)~&]:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-left))+11rem+2*var(--spacing-gutter))]",
  "md:right-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))]",
  "xl:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))]",
  "[--cd-scale:1] [[data-flow-state^=CUSTOMIZE]_&]:[--cd-scale:var(--cd-compact)] [[data-flow-state^=RITUAL]_&]:[--cd-scale:var(--cd-compact)]",
  "[--cd-compact:var(--cd-compact-stacked)] lg:[--cd-compact:var(--cd-compact-row)]",
  "[--cd-compact-top:max(6dvh,calc(max(var(--spacing-gutter),env(safe-area-inset-top))+0.75rem))] lg:[--cd-compact-top:max(10dvh,4.25rem)]",
  "[[data-flow-state^=CUSTOMIZE]_&]:top-[var(--cd-compact-top)] [[data-flow-state^=RITUAL]_&]:top-[var(--cd-compact-top)] [@media(max-height:30rem)]:top-[var(--cd-compact-top)]",
].join(" ");

/** The wish dialog replaces the sky and covers this place, so nothing may stick out around its card. */
const PART_CLASS = "relative [[data-flow-state^=WRITE]_&]:hidden";
/** The greeting is wider than the digits: while customizing and sending it stays below the festival button. */
const BANNER_TOP_CLASS = "max-lg:[[data-flow-state^=CUSTOMIZE]_&]:mt-12 max-lg:[[data-flow-state^=RITUAL]_&]:mt-12";
/** A soft veil in the night sky's own blue (COUNTDOWN_VEIL): it fades the wish stars behind the digits, not the sky. */
const VEIL_CLASS = [
  "absolute -inset-x-3 -top-8 -bottom-4 -z-10 xl:-inset-x-6 xl:-inset-y-8 [--veil-fade:1.25rem] xl:[--veil-fade:2rem]",
  "[mask-image:linear-gradient(to_right,transparent,black_var(--veil-fade),black_calc(100%-var(--veil-fade)),transparent),linear-gradient(transparent,black_var(--veil-fade),black_calc(100%-var(--veil-fade)),transparent)] [mask-composite:intersect]",
].join(" ");

const heightVars = {
  "--cd-compact-stacked": COUNTDOWN_COMPACT_SCALE.stacked,
  "--cd-compact-row": COUNTDOWN_COMPACT_SCALE.row,
  "--cd-hours": COUNTDOWN_DIGIT_HEIGHTS.hours,
  "--cd-minor": COUNTDOWN_DIGIT_HEIGHTS.minor,
  "--cd-row": COUNTDOWN_DIGIT_HEIGHTS.row,
  "--cd-final": COUNTDOWN_DIGIT_HEIGHTS.final,
  "--cd-final-wide": COUNTDOWN_DIGIT_HEIGHTS.finalWide,
};
const DIGIT_GAP = `calc(var(--cd-h) * ${(DIGIT_ADVANCE - 1) / DIGIT_BOX_HEIGHT})`;
const HOURS_HEIGHT_CLASS =
  "[--cd-h:min(calc(var(--cd-hours)*var(--cd-scale)),calc(100cqw/var(--cd-fit)))] lg:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))]";
const MINOR_HEIGHT_CLASS =
  "[--cd-h:min(calc(var(--cd-minor)*var(--cd-scale)),calc(100cqw/var(--cd-fit-minor)))] lg:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))]";
const FINAL_HEIGHT_CLASS =
  "[--cd-h:min(calc(var(--cd-final)*var(--cd-scale)),calc(100cqw/var(--cd-fit)))] lg:[--cd-h:min(calc(var(--cd-final-wide)*var(--cd-scale)),calc(100cqw/var(--cd-fit)))]";

/** Twinkle delay of the i-th digit; null = still. */
type Twinkle = (index: number) => number | null;

interface DigitGroupProps {
  readonly name: "hours" | "minutes" | "seconds";
  readonly value: number;
  readonly unit: string;
  readonly className: string;
  readonly glide: boolean;
  readonly twinkle: Twinkle;
}

function DigitGroup({ name, value, unit, className, glide, twinkle }: DigitGroupProps) {
  const digits = splitDigits(value);
  return (
    <div data-countdown-unit={name} data-countdown-value={value} className={`flex flex-col items-center ${className}`}>
      <div className="flex" style={{ gap: DIGIT_GAP }}>
        {digits.map((d, i) => (
          // Keyed from the right: when a leading digit goes, the others stay themselves.
          <StarDigit key={digits.length - i} digit={d} look={COUNTDOWN_DIGIT_LOOKS.clock} glide={glide} twinkleDelayMs={twinkle(i)} />
        ))}
      </div>
      <span className="mt-2 text-title font-semibold">{unit}</span>
    </div>
  );
}

/** Two small stars between two groups. */
function StarColon({ className }: { readonly className: string }) {
  const star = "size-[calc(var(--cd-h)*0.075)] rotate-45 bg-sky-gold";
  return (
    <div
      className={`h-[var(--cd-h)] flex-col items-center justify-evenly ${MINOR_HEIGHT_CLASS} ${className}`}
      style={{ width: `calc(var(--cd-h) * ${COUNTDOWN_GROUP_GAP})` }}
    >
      <span className={star} />
      <span className={star} />
    </div>
  );
}

const BURST_STAR_CLASS =
  "absolute -mt-[calc(var(--cd-h)*0.035)] -ml-[calc(var(--cd-h)*0.035)] size-[calc(var(--cd-h)*0.07)] bg-sky-gold shadow-[0_0_10px_2px_var(--color-sky-halo)]";

/** Midnight: the stars of the last "1" fly outward once. Transform and opacity only. */
function MidnightBurst() {
  const from = DIGIT_SHAPES[1];
  return (
    <div
      aria-hidden="true"
      data-countdown-burst=""
      className={`absolute top-[calc(var(--cd-h)/2)] left-1/2 [--cd-r:min(var(--cd-h),50cqw)] ${FINAL_HEIGHT_CLASS}`}
      style={{ "--cd-fit": digitRowRatio([2], 0) } as CSSProperties}
    >
      {Array.from({ length: COUNTDOWN_HUD.burstStars }, (_, i) => {
        const [x, y] = from[i % from.length];
        const angle = (i / COUNTDOWN_HUD.burstStars) * 2 * Math.PI;
        const reach = COUNTDOWN_HUD.burstReach[i % COUNTDOWN_HUD.burstReach.length];
        const style = {
          "--from-x": `calc(var(--cd-h) * ${(x - 0.5) / DIGIT_BOX_HEIGHT})`,
          "--from-y": `calc(var(--cd-h) * ${y / DIGIT_BOX_HEIGHT - 0.5})`,
          "--to-x": `calc(var(--cd-r) * ${Math.cos(angle) * reach})`,
          "--to-y": `calc(var(--cd-r) * ${Math.sin(angle) * reach + COUNTDOWN_HUD.burstFall})`,
          animation: `countdown-burst ${COUNTDOWN_HUD.burstMs}ms cubic-bezier(0.15, 0.7, 0.3, 1) both`,
        } as CSSProperties;
        return <span key={i} className={BURST_STAR_CLASS} style={style} />;
      })}
    </div>
  );
}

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
 * New Year countdown HUD (MFW-147, backlog 17.22; constellation digits MFW-171, 17.34): hours, minutes and seconds before the last
 * minute, one large gold number in it, the greeting banner after midnight, nothing after the greeting. The visible digits are
 * aria-hidden; screen readers get a polite region that changes at most once a minute. Reduced motion: no glide, twinkle or burst.
 */
export function NewYearCountdown({ copy, targetAtMs, timings, now, fetch }: NewYearCountdownProps) {
  const clock = useServerClock({ fetch, now });
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const serverNowMs = useCountdownNow(clock.offsetMs, true, { now });
  const state = countdownState(serverNowMs, targetAtMs, timings);
  const view = countdownHudView(state.phase);
  const announcement = countdownAnnouncement(copy, state, timings.finalMinuteMs);
  const { hours, minutes, seconds } = countdownClock(state.parts);
  const hoursLength = splitDigits(hours).length;
  const glide = !reducedMotion;
  const twinkle: Twinkle = (i) => (reducedMotion || qualityTier === "LOW" ? null : i * COUNTDOWN_HUD.twinkleStaggerMs);
  const left = state.parts.totalSeconds;
  const burst = view === "banner" && !reducedMotion && serverNowMs - targetAtMs < COUNTDOWN_HUD.burstMs;

  return (
    <div
      data-testid="new-year-countdown"
      data-countdown-phase={state.phase}
      data-countdown-view={view ?? "none"}
      data-countdown-seconds={left}
      data-countdown-synced={clock.synced ? "true" : "false"}
      className={NEW_YEAR_COUNTDOWN_CLASS}
      style={heightVars as CSSProperties}
    >
      <p role="status" aria-live="polite" className="sr-only">
        {announcement ?? ""}
      </p>
      {(view === "chip" || view === "numerals") && <StarGlowDefs />}
      {view === "chip" && (
        <div
          aria-hidden="true"
          data-countdown-part="chip"
          data-countdown-hours={hours}
          className={`${PART_CLASS} grid grid-cols-[auto_auto_auto] justify-center justify-items-center gap-y-3 lg:flex lg:items-start`}
          style={
            {
              "--cd-fit": digitRowRatio([hoursLength], 0),
              "--cd-fit-minor": digitRowRatio([2, 2], COUNTDOWN_GROUP_GAP),
              "--cd-fit-row": digitRowRatio([hoursLength, 2, 2], COUNTDOWN_GROUP_GAP),
            } as CSSProperties
          }
        >
          <div className={VEIL_CLASS} style={{ background: COUNTDOWN_VEIL }} />
          <DigitGroup
            name="hours"
            value={hours}
            unit={copy.hoursUnit}
            className={`col-span-3 ${HOURS_HEIGHT_CLASS}`}
            glide={glide}
            twinkle={twinkle}
          />
          <StarColon className="hidden lg:flex" />
          <DigitGroup
            name="minutes"
            value={minutes}
            unit={copy.minutesUnit}
            className={MINOR_HEIGHT_CLASS}
            glide={glide}
            twinkle={(i) => twinkle(i + 3)}
          />
          <StarColon className="flex" />
          <DigitGroup
            name="seconds"
            value={seconds}
            unit={copy.secondsUnit}
            className={MINOR_HEIGHT_CLASS}
            glide={glide}
            twinkle={(i) => twinkle(i + 5)}
          />
        </div>
      )}
      {view === "numerals" && (
        <div
          aria-hidden="true"
          data-countdown-part="numerals"
          data-countdown-value={left}
          data-countdown-pulse={reducedMotion ? "off" : "on"}
          className={`${PART_CLASS} flex flex-col items-center text-sky-gold ${FINAL_HEIGHT_CLASS}`}
          style={{ "--cd-fit": digitRowRatio([2], 0) } as CSSProperties}
        >
          <div className={VEIL_CLASS} style={{ background: COUNTDOWN_VEIL }} />
          <div
            className="flex"
            style={{
              gap: DIGIT_GAP,
              // Below ten the tens fade out in place and the ones move to the middle.
              transform: left < 10 ? `translateX(calc(var(--cd-h) * ${-DIGIT_ADVANCE / DIGIT_BOX_HEIGHT / 2}))` : undefined,
              transition: reducedMotion ? undefined : `transform ${COUNTDOWN_HUD.glideMs}ms ease-out`,
            }}
          >
            <span
              data-countdown-tens={left < 10 ? "off" : "on"}
              style={{ opacity: left < 10 ? 0 : 1, transition: reducedMotion ? undefined : `opacity ${COUNTDOWN_HUD.glideMs}ms ease-out` }}
            >
              <StarDigit digit={Math.floor(left / 10)} look={COUNTDOWN_DIGIT_LOOKS.final} glide={glide} twinkleDelayMs={twinkle(0)} />
            </span>
            <StarDigit digit={left % 10} look={COUNTDOWN_DIGIT_LOOKS.final} glide={glide} twinkleDelayMs={twinkle(1)} />
          </div>
          <span className="mt-3 text-title font-medium text-sky-glow">{copy.thaiTimeNote}</span>
        </div>
      )}
      {burst && <MidnightBurst />}
      {view === "banner" && (
        <p
          aria-hidden="true"
          data-countdown-part="banner"
          className={`${PART_CLASS} ${BANNER_TOP_CLASS} text-[2.5rem] leading-[3rem] font-bold text-balance text-sky-gold md:text-[4rem] md:leading-[4.5rem]`}
        >
          <span className={VEIL_CLASS} style={{ background: COUNTDOWN_VEIL }} />
          {/* Thai has no spaces inside a word: keep each part whole, so a narrow column breaks before the year. */}
          {copy.greeting.split(" ").map((word, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              <span className="inline-block">{word}</span>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
