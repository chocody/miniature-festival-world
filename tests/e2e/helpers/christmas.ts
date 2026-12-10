import { expect, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_BAND_COUNT,
  CHRISTMAS_E2E_CREATIONS_PATH,
  CHRISTMAS_E2E_EVENT_ID,
  CHRISTMAS_E2E_FIRST_BAND,
  CHRISTMAS_E2E_ZONES_PATH,
  makeChristmasBandBody,
  makeChristmasDirectoryBody,
} from "../fixtures/christmasFixtures";
import { waitForLoadingScreenGone } from "./loadingScreen";

/** Checks only the attribute (MFW-154: the flow lands in SHARED_WORLD_EXPLORE; CUSTOMIZE_OBJECT is no longer the first state). */
export async function waitForChristmasEvent(page: Page): Promise<void> {
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-active-event", CHRISTMAS_E2E_EVENT_ID);
  await waitForLoadingScreenGone(page); // MFW-162
}

export interface ChristmasWorldRoutes {
  /** Live list of the bands requested from the creations endpoint, in order. */
  readonly requestedBands: number[];
}

export async function routeChristmasWorld(
  page: Page,
  options: { readonly bandCount?: number } = {},
): Promise<ChristmasWorldRoutes> {
  const bandCount = options.bandCount ?? CHRISTMAS_E2E_BAND_COUNT;
  const requestedBands: number[] = [];
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_ZONES_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ json: makeChristmasDirectoryBody(bandCount) });
    },
  );
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) {
        return route.fulfill({ status: 400, json: { error: "invalid_query", field: "zone" } });
      }
      requestedBands.push(zone);
      return route.fulfill({ json: makeChristmasBandBody(zone) });
    },
  );
  return { requestedBands };
}

/** Pinned-tier start URL (= E2E_PINNED_TIER_URL): the FPS profiler keeps the forced tier. */
const PINNED_TIER_URL = "/?pinTier=1";

/** MFW-100: opens the Christmas tree scene with `bandCount` bands; the page lands in the shared world (MFW-154). */
export async function openChristmasTree(page: Page, bandCount: number): Promise<ChristmasWorldRoutes> {
  const routes = await routeChristmasWorld(page, { bandCount });
  await page.goto(PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  // MFW-154: the page lands in the shared world, so the tree is the first thing shown.
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`[data-christmas-scene][data-tree-band-count="${bandCount}"]`)).toBeVisible();
  return routes;
}
