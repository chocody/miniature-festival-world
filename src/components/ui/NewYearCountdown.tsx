"use client";

import { Fragment, useEffect, type CSSProperties, type Ref } from "react";
import {
  COUNTDOWN_COMPACT_SCALE,
  COUNTDOWN_DIGIT_HEIGHTS,
  COUNTDOWN_DIGIT_LOOKS,
  COUNTDOWN_FAINT_OPACITY,
  COUNTDOWN_GROUP_GAP,
  COUNTDOWN_HUD,
  COUNTDOWN_VEIL,
} from "@/config/countdownHud.config";
import type { EventCountdownCopy } from "@/config/events/eventCopy.config";
import { newYearShowReplayConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { NEW_YEAR_NIGHT_SKY } from "@/config/events/newYear.night.config";
import { NEW_YEAR_HERO_ANCHOR, NEW_YEAR_SHELL_VIEW, NEW_YEAR_SKY_BACKDROP } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { countdownState, type CountdownPhase, type CountdownTimings } from "@/core/events/countdown";
import { countdownClock, DIGIT_ADVANCE, DIGIT_BOX_HEIGHT, DIGIT_SHAPES, digitRowRatio, splitDigits } from "@/core/events/countdownDigits";
import { countdownAnnouncement, countdownHudView } from "@/core/events/countdownFormat";
import { isShowReplayAllowed, showReplayTimings } from "@/core/events/showReplay";
import { nightSkyVeil, nightSkyViewCss } from "@/core/world/nightSky";
import { useDeviceStore } from "@/store/useDeviceStore";
import { ShowReplayButton } from "./ShowReplayButton";
import { StarDigit, StarGlowDefs } from "./StarDigit";
import { useCountdownNow } from "./useCountdownNow";
import { useServerClock } from "./useServerClock";
import { useShowReplay } from "./useShowReplay";

/**
 * MFW-179: the countdown is part of the sky. This screen-sized layer lies behind the HUD and the panels, and the scene moves it as far as the
 * camera moves (useCountdownSky), so everything below is the digits' place in the plaza view. While Find My is zoomed in it is dimmed, for the
 * visitor's own star is behind it. DRAFT look.
 */
export const NEW_YEAR_COUNTDOWN_SKY_CLASS =
  "pointer-events-none fixed inset-0 -z-10 motion-safe:transition-opacity motion-safe:duration-300 [:root:has([data-sky-zoom=in])_&]:opacity-60";

/**
 * Where the countdown floats (MFW-147, MFW-165, MFW-171): the sky's centrepiece, a size container its digits fit into. It never
 * takes a touch. DRAFT layout (spec silent). Up to xl it starts right of the zone navigator while that shows (60 px wide; more when it
 * shows a message), and from md it ends left of the side panel (w-96). From xl it keeps the panel's width free on both sides, so it is
 * centred over the 2027 sign. While customizing and sending it moves up and shrinks, for the visitor's star is below it; landscape
 * phones use the same high place.
 */
export const NEW_YEAR_COUNTDOWN_CLASS = [
  "pointer-events-none absolute @container flex flex-col items-center text-center text-sky-glow",
  "[text-shadow:0_0_12px_var(--color-sky-halo),0_1px_2px_rgb(0_0_0/0.45)]",
  "[--cd-top:max(18dvh,calc(max(var(--spacing-gutter),env(safe-area-inset-top))+6.5rem))] top-[var(--cd-top)] left-[max(var(--spacing-gutter),env(safe-area-inset-left))] right-[max(var(--spacing-gutter),env(safe-area-inset-right))]",
  "max-xl:[[data-overlay-slot=top]:has(nav:not([hidden]))~*_&]:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-left))+6.5rem+2*var(--spacing-gutter))]",
  "max-xl:[[data-overlay-slot=top]:has(nav:not([hidden])_p)~*_&]:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-left))+11rem+2*var(--spacing-gutter))]",
  "md:right-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))]",
  "xl:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))]",
  "[--cd-scale:1] [[data-flow-state^=CUSTOMIZE]_&]:[--cd-scale:var(--cd-compact)] [[data-flow-state^=RITUAL]_&]:[--cd-scale:var(--cd-compact)]",
  "[--cd-compact:var(--cd-compact-stacked)] lg:[--cd-compact:var(--cd-compact-row)]",
  "[--cd-compact-top:max(6dvh,calc(max(var(--spacing-gutter),env(safe-area-inset-top))+0.75rem))] lg:[--cd-compact-top:max(10dvh,4.25rem)]",
  "[[data-flow-state^=CUSTOMIZE]_&]:[--cd-top:var(--cd-compact-top)] [[data-flow-state^=RITUAL]_&]:[--cd-top:var(--cd-compact-top)] [@media(max-height:30rem)]:[--cd-top:calc(var(--cd-compact-top)+var(--cd-replay-room,0rem))]",
].join(" ");

/**
 * MFW-180: in the shared world the clock (not the final minute or the greeting) is centred over the village. Below xl the zone navigator and
 * the panel are in the way there, so it hangs just under the navigator (its place, then two buttons, their gaps and the gauge), in one row.
 * Low landscape screens have no room under it and keep the place beside the panel.
 */
const CLOCK_PLACE_CLASS = [
  "max-xl:[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:left-[calc(max(var(--spacing-gutter),env(safe-area-inset-left))+0.5rem)]! max-xl:[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:right-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+0.5rem)]!",
  "max-xl:[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:[--cd-top:calc(max(var(--spacing-gutter),env(safe-area-inset-top))+min(28dvh,12rem)+8rem)]",
].join(" ");
const CLOCK_ROW_CLASS = "[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:flex [@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:items-start";

/** The wish dialog replaces the sky and covers this place, so nothing may stick out around its card. */
const PART_CLASS = "relative [[data-flow-state^=WRITE]_&]:hidden";
/** On low screens the replay's greeting starts lower (its button is above), so it is smaller and stays clear of the 2027 sign. */
const REPLAY_BANNER_CLASS = "[@media(max-height:30rem)]:[[data-countdown-replay=playing]_&]:text-[2.5rem] [@media(max-height:30rem)]:[[data-countdown-replay=playing]_&]:leading-[3rem]";
/** The greeting is wider than the digits: while customizing and sending it stays below the festival button. */
const BANNER_TOP_CLASS = "max-lg:[[data-flow-state^=CUSTOMIZE]_&]:mt-12 max-lg:[[data-flow-state^=RITUAL]_&]:mt-12";
/**
 * A soft veil in the night sky's own colours (COUNTDOWN_VEIL): it fades the wish stars behind the digits, not the sky. It goes while Find My
 * is zoomed in (MFW-178), so the visitor's own star is never behind it.
 */
const VEIL_CLASS = [
  "absolute -inset-x-3 -top-8 -bottom-4 -z-10 xl:-inset-x-6 xl:-inset-y-8 [--veil-fade:1.25rem] xl:[--veil-fade:2rem]",
  "[mask-image:linear-gradient(to_right,transparent,black_var(--veil-fade),black_calc(100%-var(--veil-fade)),transparent),linear-gradient(transparent,black_var(--veil-fade),black_calc(100%-var(--veil-fade)),transparent)] [mask-composite:intersect]",
  "motion-safe:transition-opacity motion-safe:duration-300 [:root:has([data-sky-zoom=in])_&]:opacity-0!",
].join(" ");

const elevationDeg = NEW_YEAR_SKY_CAMERA_ELEVATION_DEG;
const WORLD_VIEW = nightSkyViewCss({ elevationDeg, ...NEW_YEAR_SHELL_VIEW });
const HERO_VIEW = nightSkyViewCss({ elevationDeg, target: NEW_YEAR_HERO_ANCHOR, frameViewSize: NEW_YEAR_HERO.frameViewSize });
/** The veil starts 2rem above its part (VEIL_CLASS -top-8 and xl:-inset-y-8). */
const VEIL_SKY = nightSkyVeil(
  NEW_YEAR_NIGHT_SKY,
  {
    elevationDeg,
    groundY: NEW_YEAR_SKY_BACKDROP.groundY,
    skyZ: SKY_PLANE_Z - NEW_YEAR_SKY_BACKDROP.gradientDepthOffset,
    centre: "var(--cd-view-centre)",
    unit: "var(--cd-view-unit)",
    elementTop: "(var(--cd-top) - 2rem)",
  },
  COUNTDOWN_VEIL.heights,
);
const VEIL_ZENITH = NEW_YEAR_NIGHT_SKY.stops[NEW_YEAR_NIGHT_SKY.stops.length - 1].color;
/**
 * The horizon colours, over the plain zenith: they go where the scene says the digits hang above the newest zone (useCountdownSky). The camera
 * shows the plaza while customizing, wherever the visitor was in the sky (NEW_YEAR_HERO_POSE).
 */
const VEIL_SKY_CLASS = [
  "absolute inset-0 [--cd-view-centre:var(--cd-world-centre)] [--cd-view-unit:var(--cd-world-unit)]",
  "[[data-flow-state^=CUSTOMIZE]_&]:[--cd-view-centre:var(--cd-hero-centre)] [[data-flow-state^=CUSTOMIZE]_&]:[--cd-view-unit:var(--cd-hero-unit)]",
  "[[data-countdown-sky=zenith]_&]:opacity-0 [[data-flow-state^=CUSTOMIZE]_&]:opacity-100!",
].join(" ");

function SkyVeil() {
  return (
    <span className={VEIL_CLASS} style={{ background: VEIL_ZENITH, opacity: COUNTDOWN_VEIL.opacity }}>
      <span data-countdown-veil="" className={VEIL_SKY_CLASS} style={{ background: VEIL_SKY }} />
    </span>
  );
}

const heightVars = {
  "--cd-world-centre": WORLD_VIEW.centre,
  "--cd-world-unit": WORLD_VIEW.unit,
  "--cd-hero-centre": HERO_VIEW.centre,
  "--cd-hero-unit": HERO_VIEW.unit,
  "--cd-compact-stacked": COUNTDOWN_COMPACT_SCALE.stacked,
  "--cd-compact-row": COUNTDOWN_COMPACT_SCALE.row,
  "--cd-hours": COUNTDOWN_DIGIT_HEIGHTS.hours,
  "--cd-minor": COUNTDOWN_DIGIT_HEIGHTS.minor,
  "--cd-row": COUNTDOWN_DIGIT_HEIGHTS.row,
  "--cd-final": COUNTDOWN_DIGIT_HEIGHTS.final,
  "--cd-final-wide": COUNTDOWN_DIGIT_HEIGHTS.finalWide,
};
/** On low (landscape) screens the digits make room for the replay button above them. */
const REPLAY_HEIGHT_VARS = { ...heightVars, "--cd-replay-room": "3rem" };
const DIGIT_GAP = `calc(var(--cd-h) * ${(DIGIT_ADVANCE - 1) / DIGIT_BOX_HEIGHT})`;
const HOURS_HEIGHT_CLASS =
  "[--cd-h:min(calc(var(--cd-hours)*var(--cd-scale)),calc(100cqw/var(--cd-fit)))] lg:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))] [@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))]";
const MINOR_HEIGHT_CLASS =
  "[--cd-h:min(calc(var(--cd-minor)*var(--cd-scale)),calc(100cqw/var(--cd-fit-minor)))] lg:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))] [@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:[--cd-h:min(calc(var(--cd-row)*var(--cd-scale)),calc(100cqw/var(--cd-fit-row)))]";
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
  /**
   * MFW-172: called with the phase on mount and on each change: the scene follows this clock and starts none of its own. MFW-148: with
   * the device-clock time of midnight, which also changes when the server clock is read again.
   */
  readonly onPhase?: (phase: CountdownPhase, midnightAtMs: number) => void;
  /** MFW-177: the button that plays the show again, until the event closes and only while exploring the world. Absent = no button. */
  readonly replay?: { readonly eventClosesAtMs: number; readonly exploring: boolean };
  /** MFW-179: the layer the scene moves with the sky. */
  readonly skyRef?: Ref<HTMLDivElement>;
  /** Tests: device clock and fetch for the server-clock sync. */
  readonly now?: () => number;
  readonly fetch?: typeof fetch;
}

/**
 * New Year countdown HUD (MFW-147, backlog 17.22; constellation digits MFW-171, 17.34): hours, minutes and seconds before the last
 * minute, one large gold number in it, the greeting banner after midnight, nothing after the greeting. The visible digits are
 * aria-hidden; screen readers get a polite region that changes at most once a minute. Reduced motion: no glide, twinkle or burst.
 * MFW-177: a replay shows the same HUD, and reports to the same scene, from its own local clock; the real countdown runs on beside it.
 */
export function NewYearCountdown({ copy, targetAtMs, timings, onPhase, replay, skyRef, now, fetch }: NewYearCountdownProps) {
  const clock = useServerClock({ fetch, now });
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const serverNowMs = useCountdownNow(clock.offsetMs, true, { now });
  const realState = countdownState(serverNowMs, targetAtMs, timings);
  const replayTimings = showReplayTimings(timings, newYearShowReplayConfig);
  const replayAllowed =
    replay !== undefined && isShowReplayAllowed(realState.phase, serverNowMs, replay.eventClosesAtMs, replay.exploring);
  const show = useShowReplay({ targetAtMs, timings: replayTimings, allowed: replayAllowed, now });
  const playing = show.nowMs !== null;
  // From here on the HUD and the scene follow one clock: the replay's while it plays, else the server's.
  const shownNowMs = show.nowMs ?? serverNowMs;
  const state = playing ? countdownState(shownNowMs, targetAtMs, replayTimings) : realState;
  const { phase } = state;
  const midnightAtMs = targetAtMs - (show.offsetMs ?? clock.offsetMs);
  useEffect(() => onPhase?.(phase, midnightAtMs), [onPhase, phase, midnightAtMs]);
  const view = countdownHudView(phase);
  const announcement = countdownAnnouncement(copy, state, (playing ? replayTimings : timings).finalMinuteMs);
  const { hours, minutes, seconds } = countdownClock(state.parts);
  const hoursLength = splitDigits(hours).length;
  const glide = !reducedMotion;
  const twinkle: Twinkle = (i) => (reducedMotion || qualityTier === "LOW" ? null : i * COUNTDOWN_HUD.twinkleStaggerMs);
  const left = state.parts.totalSeconds;
  const burst = view === "banner" && !reducedMotion && shownNowMs - targetAtMs < COUNTDOWN_HUD.burstMs;

  return (
    <>
      <div ref={skyRef} data-testid="new-year-countdown-sky" className={NEW_YEAR_COUNTDOWN_SKY_CLASS}>
        <div
          data-testid="new-year-countdown"
          data-countdown-phase={state.phase}
          data-countdown-view={view ?? "none"}
          data-countdown-seconds={left}
          data-countdown-synced={clock.synced ? "true" : "false"}
          data-countdown-replay={playing ? "playing" : undefined}
          className={view === "chip" ? `${NEW_YEAR_COUNTDOWN_CLASS} ${CLOCK_PLACE_CLASS}` : NEW_YEAR_COUNTDOWN_CLASS}
          style={(replayAllowed ? REPLAY_HEIGHT_VARS : heightVars) as CSSProperties}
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
              className={`${PART_CLASS} grid grid-cols-[auto_auto_auto] justify-center justify-items-center gap-y-3 lg:flex lg:items-start ${CLOCK_ROW_CLASS}`}
              style={
                {
                  opacity: COUNTDOWN_FAINT_OPACITY,
                  "--cd-fit": digitRowRatio([hoursLength], 0),
                  "--cd-fit-minor": digitRowRatio([2, 2], COUNTDOWN_GROUP_GAP),
                  "--cd-fit-row": digitRowRatio([hoursLength, 2, 2], COUNTDOWN_GROUP_GAP),
                } as CSSProperties
              }
            >
              <SkyVeil />
              <DigitGroup
                name="hours"
                value={hours}
                unit={copy.hoursUnit}
                className={`col-span-3 ${HOURS_HEIGHT_CLASS}`}
                glide={glide}
                twinkle={twinkle}
              />
              <StarColon className="hidden lg:flex [@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:flex" />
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
              <SkyVeil />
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
              className={`${PART_CLASS} ${BANNER_TOP_CLASS} ${REPLAY_BANNER_CLASS} text-[2.5rem] leading-[3rem] font-bold text-balance text-sky-gold md:text-[4rem] md:leading-[4.5rem]`}
            >
              <SkyVeil />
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
      </div>
      {/* After the sky layer, not in it: the button stays on the screen. */}
      {replayAllowed && <ShowReplayButton copy={copy} playing={playing} onToggle={playing ? show.stop : show.start} />}
    </>
  );
}
