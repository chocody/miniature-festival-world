import type { ShootingStarObstacle } from "@/core/effects/shootingStarPath";

/** What the shooting star keeps clear of (MFW-176): the panel, the navigator, every HUD button with its open menu, and the countdown. */
const HARD = [
  "[data-overlay-slot=panel]",
  "[data-overlay-slot=top]",
  "[data-overlay-slot=debug]",
  "[data-overlay-slot=corner] :is(button, summary, ul, form)",
  "[data-testid=show-replay]",
].join(", ");
/** It may pass behind these when there is no other way: a landscape phone. */
const SOFT = "[data-countdown-part]";

/** Client px. What is not laid out, or only there for screen readers, is left out. */
export function readSkyObstacles(): readonly ShootingStarObstacle[] {
  const read = (selector: string, soft: boolean): ShootingStarObstacle[] =>
    Array.from(document.querySelectorAll(selector), (el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom, soft };
    }).filter((r) => r.right - r.left > 1 && r.bottom - r.top > 1);
  return [...read(HARD, false), ...read(SOFT, true)];
}
