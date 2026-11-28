import { expect, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_BAND_COUNT,
  CHRISTMAS_E2E_CREATIONS_PATH,
  CHRISTMAS_E2E_EVENT_ID,
  CHRISTMAS_E2E_FIRST_BAND,
  CHRISTMAS_E2E_ZONES_PATH,
  CHRISTMAS_E2E_CUSTOMIZE_DONE,
  CHRISTMAS_E2E_WISH_SUBMIT,
  CHRISTMAS_E2E_WISH_TEXT_LABEL,
  makeChristmasBandBody,
  makeChristmasDirectoryBody,
} from "../fixtures/christmasFixtures";

/** Checks only the attribute: the Christmas flow is not built yet, so waitForActiveEvent (CUSTOMIZE_OBJECT) cannot be used. */
export async function waitForChristmasEvent(page: Page): Promise<void> {
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-active-event", CHRISTMAS_E2E_EVENT_ID);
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
const CHRISTMAS_E2E_WISH = "ขอให้ต้นคริสต์มาสสวยงาม";

/**
 * MFW-100: opens the Christmas tree scene with `bandCount` bands. Accepts either start state: CUSTOMIZE_OBJECT (customizer done →
 * wish → submit, which enters the world) or SHARED_WORLD_EXPLORE (after MFW-154, nothing to do).
 */
export async function openChristmasTree(page: Page, bandCount: number): Promise<ChristmasWorldRoutes> {
  const routes = await routeChristmasWorld(page, { bandCount });
  await page.goto(PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  const flow = page.locator("[data-flow-state]");
  if ((await flow.getAttribute("data-flow-state")) === "CUSTOMIZE_OBJECT") {
    await page.getByRole("button", { name: CHRISTMAS_E2E_CUSTOMIZE_DONE }).click();
    await page.getByRole("textbox", { name: CHRISTMAS_E2E_WISH_TEXT_LABEL }).fill(CHRISTMAS_E2E_WISH);
    await page.getByRole("button", { name: CHRISTMAS_E2E_WISH_SUBMIT }).click();
    await expect(flow).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
  }
  await expect(page.locator(`[data-christmas-scene][data-tree-band-count="${bandCount}"]`)).toBeVisible();
  return routes;
}
