// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_FIREWORK_SHOW, NEW_YEAR_LAUNCHPADS } from "@/config/events/newYear.fx.config";
import { FIREWORK_LOOK, FIREWORK_MIN_LAUNCH_INTERVAL_MS } from "@/config/gimmicks.config";
import { EFFECT_POOL_CAPS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import { createFireworkShowLaunch, fireworkShowLaunchCount, fireworkShowRunning, fireworkShowSchedule, type FireworkShowLaunch } from "./fireworkShow";

const SHOW_MS = newYearCountdownConfig.showMs;
const LIFE_MS = FIREWORK_LOOK.shellRiseMs + FIREWORK_LOOK.burstMs;
const STEP_MS = 5;

/** Every launch seen by a device that asks on each step from `fromMs` on. */
function watch(tier: RenderTier, fromMs = 0): FireworkShowLaunch[] {
  const seen: FireworkShowLaunch[] = [];
  const out = createFireworkShowLaunch();
  for (let t = fromMs; t <= SHOW_MS + LIFE_MS; t += STEP_MS) {
    if (fireworkShowSchedule(tier, t, out) && out.index !== seen.at(-1)?.index) seen.push({ ...out });
  }
  return seen;
}

describe("fireworkShowSchedule (MFW-148)", () => {
  it("FWS1 the show is 60 s long and every pad of the schedule exists", () => {
    expect(SHOW_MS).toBe(60_000);
    const pads = NEW_YEAR_LAUNCHPADS.anglesDeg.length;
    expect([...NEW_YEAR_FIREWORK_SHOW.padOrder].sort()).toEqual(Array.from({ length: pads }, (_, i) => i)); // round-robin
    for (const b of NEW_YEAR_FIREWORK_SHOW.still.bursts) expect(b.pad).toBeLessThan(pads);
  });

  it.each(QUALITY_TIERS)("FWS2 %s: over the whole show, bursts never exceed the pool cap and launches never exceed 3 per second", (tier) => {
    const cap = EFFECT_POOL_CAPS[tier].firework;
    const interval = NEW_YEAR_FIREWORK_SHOW.intervalMs[tier];
    expect(interval).toBeGreaterThanOrEqual(LIFE_MS / cap);
    expect(interval).toBeGreaterThanOrEqual(FIREWORK_MIN_LAUNCH_INTERVAL_MS);
    const launches = watch(tier);
    expect(launches).toHaveLength(fireworkShowLaunchCount(tier));
    let most = 0;
    for (let t = 0; t <= SHOW_MS + LIFE_MS; t += STEP_MS) {
      const inAir = launches.filter((l) => l.atMs <= t && t < l.atMs + LIFE_MS).length;
      expect(inAir).toBeLessThanOrEqual(cap);
      most = Math.max(most, inAir);
      expect(launches.filter((l) => l.atMs > t - 1_000 && l.atMs <= t).length).toBeLessThanOrEqual(3);
    }
    expect(most).toBe(cap); // the show uses what the tier allows
  });

  it.each(QUALITY_TIERS)("FWS3 %s: starts at midnight, has no gap and ends inside the show", (tier) => {
    const launches = watch(tier);
    expect(launches[0]).toMatchObject({ index: 0, atMs: 0 });
    launches.forEach((l, i) => expect(l.atMs).toBe(i * NEW_YEAR_FIREWORK_SHOW.intervalMs[tier]));
    const endMs = launches.at(-1)!.atMs + LIFE_MS;
    expect(endMs).toBeLessThanOrEqual(SHOW_MS);
    expect(endMs).toBeGreaterThan(SHOW_MS - NEW_YEAR_FIREWORK_SHOW.intervalMs[tier]);
    expect(fireworkShowRunning(tier, endMs - 1)).toBe(true);
    expect(fireworkShowRunning(tier, endMs)).toBe(false);
  });

  it("FWS4 a late joiner sees the same launches as everybody else, the one in the air first", () => {
    for (const tier of QUALITY_TIERS) {
      const all = watch(tier);
      const late = watch(tier, 31_000);
      expect(late[0].atMs).toBeLessThanOrEqual(31_000);
      expect(late).toEqual(all.slice(late[0].index));
    }
  });

  it("FWS5 pads take turns, neighbours in time differ in pad and colour, and the tier changes only the pace", () => {
    const high = watch("HIGH");
    for (let i = 1; i < high.length; i++) {
      expect(high[i].pad).not.toBe(high[i - 1].pad);
      expect(high[i].paletteIndex % FIREWORK_LOOK.palette.length).not.toBe(high[i - 1].paletteIndex % FIREWORK_LOOK.palette.length);
    }
    expect(new Set(high.slice(0, 4).map((l) => l.pad)).size).toBe(4);
    watch("LOW").forEach((l, i) => expect({ ...l, atMs: 0 }).toEqual({ ...high[i], atMs: 0 }));
  });

  it("FWS6 nothing outside the show or for a phase that is not a number; it writes into the caller's object", () => {
    const out = createFireworkShowLaunch();
    for (const bad of [-1, SHOW_MS, SHOW_MS + 1, NaN, Infinity, -Infinity]) {
      expect(fireworkShowSchedule("HIGH", bad, out)).toBe(false);
      expect(fireworkShowRunning("HIGH", bad)).toBe(false);
    }
    expect(out).toEqual(createFireworkShowLaunch());
    expect(fireworkShowSchedule("HIGH", 0, out)).toBe(true);
    expect(out.index).toBe(0);
  });
});
