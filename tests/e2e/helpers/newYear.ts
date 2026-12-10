import { expect, type Page } from "@playwright/test";
import {
  NEW_YEAR_E2E_CREATIONS_PATH,
  NEW_YEAR_E2E_EVENT_ID,
  NEW_YEAR_E2E_FIRST_ZONE,
  NEW_YEAR_E2E_FULL_ZONE_ID,
  NEW_YEAR_E2E_SERVER_NOW,
  NEW_YEAR_E2E_TIME_PATH,
  NEW_YEAR_E2E_ZONE_COUNT,
  NEW_YEAR_E2E_ZONES_PATH,
  makeNewYearDirectoryBody,
  makeNewYearFullZoneBody,
  makeNewYearTimeBody,
  makeNewYearZoneBody,
} from "../fixtures/newYearFixtures";
import { waitForLoadingScreenGone } from "./loadingScreen";

/** Checks only the attribute (the New Year page is still the placeholder river scene). */
export async function waitForNewYearEvent(page: Page): Promise<void> {
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-active-event", NEW_YEAR_E2E_EVENT_ID);
  await waitForLoadingScreenGone(page); // MFW-162
}

export interface NewYearSkyRoutes {
  /** Live list of the zones requested from the creations endpoint, in order. */
  readonly requestedZones: number[];
}

/** Serves the sky directory and the zone bodies; zones in `fullZoneIds` have every star slot occupied. */
export async function routeNewYearSky(
  page: Page,
  options: {
    readonly zoneCount?: number;
    readonly fullZoneIds?: readonly number[];
    /** zone -> number of stars served (the first slots); `fullZoneIds` wins if a zone is in both. */
    readonly partialZones?: Readonly<Record<number, number>>;
  } = {},
): Promise<NewYearSkyRoutes> {
  const zoneCount = options.zoneCount ?? NEW_YEAR_E2E_ZONE_COUNT;
  const fullZoneIds = options.fullZoneIds ?? [NEW_YEAR_E2E_FULL_ZONE_ID];
  const partialZones = options.partialZones ?? {};
  const requestedZones: number[] = [];
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_ZONES_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ json: makeNewYearDirectoryBody(zoneCount) });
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
      requestedZones.push(zone);
      const partial = partialZones[zone];
      return route.fulfill({
        json: fullZoneIds.includes(zone)
          ? makeNewYearFullZoneBody(zone)
          : makeNewYearZoneBody(zone, partial === undefined ? 0 : partial),
      });
    },
  );
  return { requestedZones };
}

export interface NewYearTimeRoutes {
  /** Live list of the `now` values served, in order. */
  readonly served: string[];
}

/** Mocks GET /api/time (the route itself arrives with 17.21). */
export async function routeNewYearTime(page: Page, options: { readonly now?: string } = {}): Promise<NewYearTimeRoutes> {
  const now = options.now ?? NEW_YEAR_E2E_SERVER_NOW;
  const body = makeNewYearTimeBody(now);
  const served: string[] = [];
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_TIME_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      served.push(now);
      return route.fulfill({ status: 200, headers: { "cache-control": "no-store" }, json: body });
    },
  );
  return { served };
}
