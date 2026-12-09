import { expect, test } from "@playwright/test";
import {
  NEW_YEAR_E2E_DIRECTORY,
  NEW_YEAR_E2E_SERVER_NOW,
  NEW_YEAR_E2E_ZONE_CAPACITY,
  NEW_YEAR_E2E_ZONE_COUNT,
  makeNewYearFullZoneBody,
} from "./fixtures/newYearFixtures";
import { routeNewYearSky, routeNewYearTime, waitForNewYearEvent } from "./helpers/newYear";

test("NYS1 the new-year server opens the new_year event", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await waitForNewYearEvent(page);
});

test("NYS2 the 6-zone sky directory, the full zone and the server time are served to the page", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const sky = await routeNewYearSky(page);
  const time = await routeNewYearTime(page);
  await page.goto("/");
  await waitForNewYearEvent(page);
  // FlowRoot's enterWorld loads a zone on landing.
  await expect.poll(() => sky.requestedZones.length).toBeGreaterThan(0);
  const getJson = (path: string) => page.evaluate(async (p) => (await fetch(p)).json(), path);

  expect(await getJson("/api/zones?event=new_year")).toEqual(NEW_YEAR_E2E_DIRECTORY);
  const zone = await getJson("/api/creations?event=new_year&zone=6");
  expect(zone).toEqual(makeNewYearFullZoneBody());
  expect(zone.items.length).toBe(NEW_YEAR_E2E_ZONE_CAPACITY);
  const clock = await page.evaluate(async () => {
    const res = await fetch("/api/time");
    return { body: await res.json(), cacheControl: res.headers.get("cache-control") };
  });
  expect(clock.body).toEqual({ now: NEW_YEAR_E2E_SERVER_NOW });
  expect(clock.cacheControl).toBe("no-store");

  expect(time.served.length).toBeGreaterThanOrEqual(1);
  for (const z of sky.requestedZones) {
    expect(Number.isInteger(z)).toBe(true);
    expect(z).toBeGreaterThanOrEqual(1);
    expect(z).toBeLessThanOrEqual(NEW_YEAR_E2E_ZONE_COUNT);
  }
  expect(pageErrors).toEqual([]);
});

test("NYS3 the real /api/time is fresh per request", async ({ request }) => {
  const read = async () => {
    const res = await request.get("/api/time");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("no-store");
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["now"]);
    expect(body.now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    return Date.parse(body.now);
  };
  const first = await read();
  await new Promise((r) => setTimeout(r, 25));
  const second = await read();
  expect(second).toBeGreaterThan(first);
});
