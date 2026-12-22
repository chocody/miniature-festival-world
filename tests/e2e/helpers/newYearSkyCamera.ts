import { expect, type Page } from "@playwright/test";
import { routeNewYearSky, waitForNewYearEvent, type NewYearSkyRoutes } from "./newYear";
import { E2E_PINNED_TIER_URL, installSceneProbe, readRenderInfo } from "./sceneProbe";
import { forceTier } from "./stage";

/** MFW-137 (17.12): helpers of the New Year sky camera spec. No `src/` imports: the constants mirror the config (a unit test pins them). */

/** = (SKY_ZONE_WIDTH - NEW_YEAR_SKY_FRAME_VIEW_SIZE.width) / 2 (MFW-178: at the pan clamp a phone sees the side of the zone). */
export const NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH = 4;
/** Test only: CSS px of one vertical stroke. */
export const NEW_YEAR_E2E_SKY_STROKE_PX = 100;
/** Test only: CSS px of one horizontal stroke, and how many cross from one clamp to the other (NEL1 proves it). */
export const NEW_YEAR_E2E_SKY_PAN_STROKE_PX = 200;
export const NEW_YEAR_E2E_SKY_PAN_STROKES = 4;
/** Test only: most strokes the vertical-travel check makes (NEL2 proves it is enough). */
export const NEW_YEAR_E2E_SKY_MAX_STROKES = 12;
/** Test only: mouse-move steps per stroke. */
const STROKE_STEPS = 8;

/** Device memory / cores that the profiler maps to each forced tier (as the other specs). */
const TIER_DEVICE: Readonly<Record<"HIGH" | "LOW", readonly [number, number]>> = { HIGH: [8, 8], LOW: [2, 2] };

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Like openNewYearPlaza, and returns the zone requests of the served sky. Call before any other goto. */
export async function openNewYearSky(
  page: Page,
  options: { readonly zoneCount: number; readonly tier: "HIGH" | "LOW" },
): Promise<NewYearSkyRoutes> {
  const [memory, cores] = TIER_DEVICE[options.tier];
  await forceTier(page, memory, cores);
  await installSceneProbe(page);
  const routes = await routeNewYearSky(page, { zoneCount: options.zoneCount, fullZoneIds: [] });
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForNewYearEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  const scene = page.locator(`[data-new-year-scene][data-sky-zone-count="${options.zoneCount}"]`);
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("data-quality-tier", options.tier);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
  return routes;
}

/** One mouse drag of (dx, dy) CSS px from the canvas centre, in 8 steps. */
export async function skyStroke(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.locator("[data-new-year-scene] canvas").boundingBox();
  if (!box) throw new Error("no canvas");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: STROKE_STEPS });
  await page.mouse.up();
}
