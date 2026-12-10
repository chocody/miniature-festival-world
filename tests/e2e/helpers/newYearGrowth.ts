import { expect, type Page, type Route } from "@playwright/test";
import {
  NEW_YEAR_E2E_CREATIONS_PATH,
  NEW_YEAR_E2E_FIRST_ZONE,
  NEW_YEAR_E2E_ZONES_PATH,
  makeNewYearDirectoryBody,
  makeNewYearZoneBody,
} from "../fixtures/newYearFixtures";
import { NEW_YEAR_E2E_GROWTH_STARS_PER_ZONE } from "../fixtures/newYearGrowthFixtures";
import type { GrowingDirectory } from "./christmasGrowth";
import { waitForNewYearEvent } from "./newYear";
import { NEW_YEAR_E2E_SKY_MAX_STROKES, skyStroke } from "./newYearSkyCamera";
import { E2E_PINNED_TIER_URL, installSceneProbe, readRenderInfo } from "./sceneProbe";
import { forceTier } from "./stage";

/*
 * MFW-143 (backlog 17.18) e2e helpers: a New Year sky whose zone count the test can raise, with one directory reply held back so
 * the test reads the scene right before the growth lands. Never imports src/.
 */

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Opens the New Year sky with `initialCount` zones (LOW tier); the directory count can then grow. */
export async function openGrowingNewYearSky(page: Page, initialCount: number): Promise<GrowingDirectory> {
  let count = initialCount;
  let parkRequested = false;
  let parked: Route | null = null;
  let onParked: (() => void) | null = null;
  // The same device values as newYearSkyCamera.ts maps to LOW.
  await forceTier(page, 2, 2);
  await installSceneProbe(page);
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_ZONES_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (parkRequested) {
        parkRequested = false;
        parked = route;
        onParked?.();
        return;
      }
      return route.fulfill({ json: makeNewYearDirectoryBody(count) });
    },
  );
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < NEW_YEAR_E2E_FIRST_ZONE) {
        return route.fulfill({ status: 400, json: { error: "invalid_query", field: "zone" } });
      }
      return route.fulfill({ json: makeNewYearZoneBody(zone, NEW_YEAR_E2E_GROWTH_STARS_PER_ZONE) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForNewYearEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`[data-new-year-scene][data-sky-zone-count="${initialCount}"]`)).toBeVisible();
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
  return {
    setCount(n: number) {
      count = n;
    },
    parkNext() {
      parkRequested = true;
    },
    waitForParked() {
      if (parked !== null) return Promise.resolve();
      return new Promise<void>((resolve) => {
        onParked = () => {
          onParked = null;
          resolve();
        };
      });
    },
    async releaseParked() {
      const route = parked as Route | null;
      parked = null;
      if (route === null) throw new Error("no parked directory request");
      await route.fulfill({ json: makeNewYearDirectoryBody(count) });
    },
  };
}

/** Repeats a vertical stroke of `dy` CSS px until `done(current zone)`; returns that zone. Throws after the stroke cap. */
export async function travelSky(page: Page, dy: number, done: (zone: number) => boolean): Promise<number> {
  const scene = page.locator("[data-new-year-scene]");
  const zone = async () => Number(await scene.getAttribute("data-sky-current-zone"));
  for (let strokes = 0; strokes < NEW_YEAR_E2E_SKY_MAX_STROKES; strokes += 1) {
    const z = await zone();
    if (done(z)) return z;
    await skyStroke(page, 0, dy);
    await twoFrames(page); // the zone report runs in the next frame
    await twoFrames(page);
  }
  const z = await zone();
  if (done(z)) return z;
  throw new Error(`travelSky: not done after ${NEW_YEAR_E2E_SKY_MAX_STROKES} strokes (zone ${z})`);
}
