"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";
import { COUNTDOWN_HUD, type DigitLook } from "@/config/countdownHud.config";
import { DIGIT_BOX_HEIGHT, digitLine, digitStars, mixDigitStars, starTransform } from "@/core/events/countdownDigits";

const VIEW_BOX = `0 0 1 ${DIGIT_BOX_HEIGHT}`;
const SVG_CLASS = "absolute inset-0 size-full overflow-visible";
/** The glow gradient every star shares; drawn once by the countdown. */
export const STAR_GLOW_ID = "countdown-star-glow";

const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function StarGlowDefs() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <radialGradient id={STAR_GLOW_ID}>
        <stop offset="0" stopColor="var(--color-sky-gold)" stopOpacity="0.75" />
        <stop offset="0.45" stopColor="var(--color-sky-gold)" stopOpacity="0.22" />
        <stop offset="1" stopColor="var(--color-sky-gold)" stopOpacity="0" />
      </radialGradient>
    </svg>
  );
}

export interface StarDigitProps {
  readonly digit: number;
  readonly look: DigitLook;
  /** false = the digit switches at once (reduced motion). */
  readonly glide: boolean;
  /** Delay of this digit's twinkle in ms; null = no twinkle. */
  readonly twinkleDelayMs: number | null;
}

/**
 * One constellation digit (MFW-171), `--cd-h` tall. React draws the first shape only; later digits move the same stars by hand in
 * animation frames, so a tick re-renders nothing and a digit that did not change costs nothing. The glow is its own layer and its
 * twinkle animates that layer's opacity, so it never repaints.
 */
export const StarDigit = memo(function StarDigit({ digit, look, glide, twinkleDelayMs }: StarDigitProps) {
  const [first] = useState(() => digitStars(digit));
  const shown = useRef(first);
  const glows = useRef<SVGSVGElement>(null);
  const figure = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const target = digitStars(digit);
    const from = shown.current;
    const draw = (t: number) => {
      const stars = mixDigitStars(from, target, easeOut(t));
      shown.current = stars;
      const line = digitLine(stars);
      figure.current?.querySelectorAll("polyline").forEach((el) => el.setAttribute("points", line));
      const scale = 1 + COUNTDOWN_HUD.glideSwell * Math.sin(Math.PI * t);
      for (const layer of [glows.current, figure.current]) {
        layer?.querySelectorAll("[data-star]").forEach((el, i) => {
          el.setAttribute("transform", starTransform(stars[i], scale));
          el.setAttribute("opacity", String(stars[i].lit));
        });
      }
    };
    if (from.every((s, i) => s.x === target[i].x && s.y === target[i].y && s.lit === target[i].lit)) return;
    if (!glide) return draw(1);
    let start: number | null = null;
    let frame = requestAnimationFrame(function step(now) {
      start ??= now;
      const t = Math.min(1, (now - start) / COUNTDOWN_HUD.glideMs);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [digit, glide]);

  const line = digitLine(first);
  const r = look.star;
  return (
    <span data-countdown-digit={digit} className="relative block h-[var(--cd-h)] w-[calc(var(--cd-h)/1.6)] shrink-0">
      <svg
        ref={glows}
        viewBox={VIEW_BOX}
        className={SVG_CLASS}
        style={
          twinkleDelayMs === null
            ? undefined
            : { animation: `countdown-twinkle ${COUNTDOWN_HUD.twinkleMs}ms ease-in-out ${-twinkleDelayMs}ms infinite alternate` }
        }
      >
        {first.map((s, i) => (
          <circle key={i} data-star="" r={look.glow} fill={`url(#${STAR_GLOW_ID})`} transform={starTransform(s)} opacity={s.lit} />
        ))}
      </svg>
      <svg ref={figure} viewBox={VIEW_BOX} className={SVG_CLASS} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={line} strokeWidth={look.halo} opacity={0.22} />
        <polyline points={line} strokeWidth={look.line} opacity={0.9} />
        {first.map((s, i) => (
          <path
            key={i}
            data-star=""
            d={`M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`}
            fill="currentColor"
            stroke="none"
            transform={starTransform(s)}
            opacity={s.lit}
          />
        ))}
      </svg>
    </span>
  );
});
