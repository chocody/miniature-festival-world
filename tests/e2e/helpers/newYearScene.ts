import { expect, type Page } from "@playwright/test";
import { routeNewYearSky, waitForNewYearEvent } from "./newYear";
import { E2E_PINNED_TIER_URL, installSceneProbe, readRenderInfo } from "./sceneProbe";
import { forceTier } from "./stage";

/** Device memory / cores that the profiler maps to each forced tier (as the other specs). */
const TIER_DEVICE = { HIGH: [8, 8], MEDIUM: [4, 8], LOW: [2, 2] } as const;
export type NewYearPlazaTier = keyof typeof TIER_DEVICE;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/**
 * MFW-135: opens the New Year plaza (SHARED_WORLD_EXPLORE) on a pinned tier with `zoneCount` sky zones (`starsPerZone` wish stars each, default none) and the scene probe
 * installed; resolves once a frame has been drawn. Call before any other goto.
 */
export async function openNewYearPlaza(
  page: Page,
  options: { readonly zoneCount: number; readonly tier: NewYearPlazaTier; readonly starsPerZone?: number },
): Promise<void> {
  const [memory, cores] = TIER_DEVICE[options.tier];
  await forceTier(page, memory, cores);
  await installSceneProbe(page);
  const partialZones = Object.fromEntries(Array.from({ length: options.zoneCount }, (_, i) => [i + 1, options.starsPerZone ?? 0]));
  await routeNewYearSky(page, { zoneCount: options.zoneCount, fullZoneIds: [], partialZones });
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForNewYearEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  const scene = page.locator(`[data-new-year-scene][data-sky-zone-count="${options.zoneCount}"]`);
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("data-quality-tier", options.tier);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}
