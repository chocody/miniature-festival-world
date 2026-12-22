import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_DROP_TO_LOW_FPS, recordsFpsOnly } from "./fixtures/christmasOrnamentFixtures";
import { E2E_MAX_SHADER_PROGRAMS, E2E_PERF_TEST_TIMEOUT_MS } from "./fixtures/perfAudit";
import {
  E2E_NEW_YEAR_ALL_ZONES,
  E2E_NEW_YEAR_STAR_REST_SCALES,
  E2E_NEW_YEAR_STAR_VIEWS,
  E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS,
  E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS,
  E2E_NEW_YEAR_STARS_LOW_MAX_TRIANGLES,
  E2E_NEW_YEAR_STARS_TRAVEL_ZONE,
  E2E_NEW_YEAR_STATIC_WAIT_MS,
  E2E_NEW_YEAR_TWINKLE_TIMEOUT_MS,
} from "./fixtures/newYearStarFixtures";
import { measureRenderFps } from "./helpers/christmasOrnaments";
import { openNewYearStarSky, readStarState, travelSkyUpToZone, waitForStars } from "./helpers/newYearStars";
import { readProgramCount, readRenderInfo } from "./helpers/sceneProbe";

/**
 * MFW-138 (backlog 17.13): the wish stars of the streamed sky zones on the 6-zone fixture. WSTE1 asserts FPS locally / in the loop
 * verify and only records it on GitHub Actions (recordsFpsOnly; owner decision 2026-12-02, docs/ci.md). Every check polls the scene
 * probe; nothing waits for an animation by time except the reduced-motion re-read.
 */
/** = TIER_MAX_RENDER_PIXELS.LOW (390 × 844): the documented LOW phone size. */
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;
/** The full zones of the twinkle checks (the HIGH star window of zone 6). */
const HIGH_FULL_ZONES = [4, 5, 6] as const;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("WSTE1 LOW: six full zones stay above the drop-to-LOW FPS (newest zone and after travelling up)", async ({ page }, testInfo) => {
    test.setTimeout(E2E_PERF_TEST_TIMEOUT_MS);
    await page.setViewportSize(PHONE);
    const low = E2E_NEW_YEAR_STAR_VIEWS.LOW;
    await openNewYearStarSky(page, { tier: "LOW", fullZoneIds: E2E_NEW_YEAR_ALL_ZONES });
    await waitForStars(page, { zones: low.newest, lod: low.lod });
    const newest = await measureRenderFps(page);

    await travelSkyUpToZone(page, E2E_NEW_YEAR_STARS_TRAVEL_ZONE);
    await waitForStars(page, { zones: low.travelled, lod: low.lod });
    const travelled = await measureRenderFps(page);

    console.log(`WSTE1 LOW fps: newest zone ${newest.toFixed(2)}, zone 3 ${travelled.toFixed(2)}`);
    await testInfo.attach("new-year-stars-fps.json", {
      body: JSON.stringify({ threshold: CHRISTMAS_E2E_DROP_TO_LOW_FPS, newestZone: newest, zone3: travelled }),
      contentType: "application/json",
    });
    if (recordsFpsOnly(process.env)) {
      testInfo.annotations.push({
        type: "fps (recorded, not asserted on GitHub Actions)",
        description: `newest zone ${newest.toFixed(2)} fps, zone 3 ${travelled.toFixed(2)} fps, threshold ${CHRISTMAS_E2E_DROP_TO_LOW_FPS}`,
      });
      return;
    }
    expect(newest).toBeGreaterThan(CHRISTMAS_E2E_DROP_TO_LOW_FPS);
    expect(travelled).toBeGreaterThan(CHRISTMAS_E2E_DROP_TO_LOW_FPS);
  });

  test("WSTE4 HIGH under reduced motion: every star stays at its rest scale", async ({ page }) => {
    test.slow();
    await page.setViewportSize(PHONE);
    const high = E2E_NEW_YEAR_STAR_VIEWS.HIGH;
    await openNewYearStarSky(page, { tier: "HIGH", fullZoneIds: HIGH_FULL_ZONES });
    const first = await waitForStars(page, { zones: high.newest, lod: high.lod });
    expect(first.batches.map((b) => b.scale0)).toEqual(first.batches.map((b) => E2E_NEW_YEAR_STAR_REST_SCALES[b.name]));
    await page.waitForTimeout(E2E_NEW_YEAR_STATIC_WAIT_MS);
    await twoFrames(page);
    const again = await readStarState(page);
    expect(again.batches.map((b) => b.scale0)).toEqual(again.batches.map((b) => E2E_NEW_YEAR_STAR_REST_SCALES[b.name]));
  });

  for (const tier of ["HIGH", "LOW"] as const) {
    for (const size of [PHONE, DESKTOP]) {
      test(`WSTE5 screenshot of a full zone, ${tier} ${size.name}`, async ({ page }, testInfo) => {
        test.slow();
        await page.setViewportSize({ width: size.width, height: size.height });
        const v = E2E_NEW_YEAR_STAR_VIEWS[tier];
        await openNewYearStarSky(page, { tier, fullZoneIds: [6] });
        await waitForStars(page, { zones: v.newest, lod: v.lod });
        await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
        await twoFrames(page);
        const file = `new-year-stars-${tier.toLowerCase()}-${size.name}.png`;
        const path = testInfo.outputPath(file);
        await page.screenshot({ path });
        await testInfo.attach(file, { path, contentType: "image/png" });
      });
    }
  }
});

test("WSTE2 LOW: the stars add one draw call per design, within the triangle budget and the shader program cap", async ({
  page,
  context,
}, testInfo) => {
  test.slow();
  const low = E2E_NEW_YEAR_STAR_VIEWS.LOW;
  const measure = async (p: Page, fullZoneIds: readonly number[]) => {
    await p.setViewportSize(PHONE);
    await openNewYearStarSky(p, { tier: "LOW", fullZoneIds });
    if (fullZoneIds.length === 0) await expect.poll(async () => (await readStarState(p)).zones).toBe(low.newest);
    else await waitForStars(p, { zones: low.newest, lod: low.lod });
    await twoFrames(p);
    const info = (await readRenderInfo(p))!;
    const programs = (await readProgramCount(p))!;
    return { calls: info.calls, triangles: info.triangles, programs };
  };
  const a = await measure(page, []);
  const second = await context.newPage();
  const b = await measure(second, E2E_NEW_YEAR_ALL_ZONES);
  testInfo.annotations.push({ type: "new-year-stars-low-render", description: JSON.stringify({ emptySky: a, fullSky: b }) });
  console.log(`WSTE2 LOW render info: ${JSON.stringify({ emptySky: a, fullSky: b })}`);
  expect(b.calls - a.calls).toBe(E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS);
  expect(b.calls).toBeLessThanOrEqual(E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS);
  expect(b.triangles - a.triangles).toBeLessThanOrEqual(E2E_NEW_YEAR_STARS_LOW_MAX_TRIANGLES);
  expect(b.programs).toBeLessThanOrEqual(E2E_MAX_SHADER_PROGRAMS);
});

test("WSTE3 HIGH with motion: the stars twinkle (a star shrinks below the rest scale, none grows above it)", async ({ page }) => {
  test.slow();
  await page.setViewportSize(PHONE);
  const high = E2E_NEW_YEAR_STAR_VIEWS.HIGH;
  await openNewYearStarSky(page, { tier: "HIGH", fullZoneIds: HIGH_FULL_ZONES });
  await waitForStars(page, { zones: high.newest, lod: high.lod });
  await expect
    .poll(async () => (await readStarState(page)).batches.some((b) => b.scale0 !== null && b.scale0 < E2E_NEW_YEAR_STAR_REST_SCALES[b.name]), {
      timeout: E2E_NEW_YEAR_TWINKLE_TIMEOUT_MS,
    })
    .toBe(true);
  const s = await readStarState(page);
  for (const b of s.batches) {
    expect(b.scale0, b.name).not.toBeNull();
    expect(b.scale0!, b.name).toBeLessThanOrEqual(E2E_NEW_YEAR_STAR_REST_SCALES[b.name]);
  }
});
