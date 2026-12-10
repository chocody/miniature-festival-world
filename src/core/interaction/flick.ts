import type { FlickConfig } from "@/config/events/newYear.send.config";

/*
 * MFW-141 (story 17.16): a pure flick classifier. Generic (any upward flick); the numbers come from the caller's config (the New Year
 * send uses NEW_YEAR_FLICK). Speed is the whole-gesture average. Allocates nothing. Import by path (not from the barrel).
 */

export type FlickVerdict = "FLICK_UP" | "TOO_SHORT" | "OFF_ANGLE" | "TOO_SLOW" | "INVALID";

/** One gesture end: client CSS px (y grows downward) and a timestamp in ms. */
export interface FlickSample {
  readonly x: number;
  readonly y: number;
  readonly timeMs: number;
}

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Classifies the gesture from `start` to `end`; the first failing check wins: INVALID (a non-finite field or dt ≤ 0), TOO_SHORT
 * (distance below minDistancePx), OFF_ANGLE (more than maxAngleFromVerticalDeg from straight up; straight down is 180°), TOO_SLOW
 * (average speed below minSpeedPxPerMs), else FLICK_UP. Every bound is inclusive.
 */
export function classifyFlick(start: FlickSample, end: FlickSample, cfg: FlickConfig): FlickVerdict {
  if (
    !Number.isFinite(start.x) ||
    !Number.isFinite(start.y) ||
    !Number.isFinite(start.timeMs) ||
    !Number.isFinite(end.x) ||
    !Number.isFinite(end.y) ||
    !Number.isFinite(end.timeMs)
  ) {
    return "INVALID";
  }
  const dt = end.timeMs - start.timeMs;
  if (!(dt > 0)) return "INVALID";
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < cfg.minDistancePx) return "TOO_SHORT";
  const angleDeg = Math.atan2(Math.abs(dx), -dy) * RAD_TO_DEG;
  if (angleDeg > cfg.maxAngleFromVerticalDeg) return "OFF_ANGLE";
  if (dist / dt < cfg.minSpeedPxPerMs) return "TOO_SLOW";
  return "FLICK_UP";
}
