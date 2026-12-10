import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readCamera } from "./helpers/cameraProbe";
import { readRiseSamples, startRiseSampler, stopRiseSampler } from "./helpers/christmasGrowth";
import { openGrowingNewYearSky, travelSky } from "./helpers/newYearGrowth";
import { NEW_YEAR_E2E_SKY_STROKE_PX } from "./helpers/newYearSkyCamera";
import { waitForCameraRest } from "./helpers/sceneProbe";
import { NEW_YEAR_E2E_SKY_RISE_GROUP_NAME, NEW_YEAR_E2E_SKY_ROW_PITCH } from "./fixtures/newYearGrowthFixtures";

/**
 * MFW-143 (backlog 17.18): the fixture directory grows from 3 to 4 zones while the visitor looks at the sky. A newest-zone viewer
 * ends on the new newest zone without the camera moving; anyone else keeps their place (the camera rises with the sky). With
 * motion on the zones spring up from where they were. Runs in the `new-year` Playwright project.
 */
const SCENE = "[data-new-year-scene]";
const P = NEW_YEAR_E2E_SKY_ROW_PITCH;
const STROKE = NEW_YEAR_E2E_SKY_STROKE_PX;

const expectZone = (page: Page, zone: number) => expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(zone));
const expectZoneCount = (page: Page, n: number) => expect(page.locator(SCENE)).toHaveAttribute("data-sky-zone-count", String(n));
async function cameraY(page: Page): Promise<number> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!.y;
}
async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("reduced motion (instant)", () => {
  test.use({ reducedMotion: "reduce" });

  test("NYG1 a viewer at the newest zone ends on the new newest zone; the camera and the sky do not move", async ({ page }, testInfo) => {
    test.slow();
    const dir = await openGrowingNewYearSky(page, 3);
    await travelSky(page, STROKE, (z) => z !== 3);
    dir.parkNext();
    dir.setCount(4);
    await travelSky(page, -STROKE, (z) => z === 3);
    await dir.waitForParked();
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "ny-growth-newest-before");
    await startRiseSampler(page, NEW_YEAR_E2E_SKY_RISE_GROUP_NAME);
    await dir.releaseParked();
    await expectZoneCount(page, 4);
    await expectZone(page, 4);
    expect(await cameraY(page)).toBeCloseTo(y0, 6);
    await expect.poll(async () => (await readRiseSamples(page)).length).toBeGreaterThan(0);
    const samples = await stopRiseSampler(page);
    for (const y of samples) expect(y).toBe(0);
    await shoot(page, testInfo, "ny-growth-newest-after");
  });

  test("NYG2 a viewer off the newest zone keeps their place: the camera rises with the sky by one row pitch", async ({ page }, testInfo) => {
    test.slow();
    const dir = await openGrowingNewYearSky(page, 3);
    dir.parkNext();
    dir.setCount(4);
    const z = await travelSky(page, STROKE, (zone) => zone !== 3);
    await dir.waitForParked();
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "ny-growth-keep-before");
    await dir.releaseParked();
    await expectZoneCount(page, 4);
    await expect.poll(() => cameraY(page)).toBeCloseTo(y0 + P, 6);
    await expectZone(page, z);
    await shoot(page, testInfo, "ny-growth-keep-after");
  });
});

test.describe("motion on (spring)", () => {
  test.use({ reducedMotion: "no-preference" });

  test("NYG3 a newest-zone viewer stays put while the zones spring up from where they were", async ({ page }, testInfo) => {
    test.slow();
    const dir = await openGrowingNewYearSky(page, 3);
    await travelSky(page, STROKE, (z) => z !== 3);
    await waitForCameraRest(page);
    dir.parkNext();
    dir.setCount(4);
    await travelSky(page, -STROKE, (z) => z === 3);
    await dir.waitForParked();
    await waitForCameraRest(page);
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "ny-growth-spring-before");
    await startRiseSampler(page, NEW_YEAR_E2E_SKY_RISE_GROUP_NAME);
    await dir.releaseParked();
    await expectZoneCount(page, 4);
    await expectZone(page, 4);
    // The spring starts where the zones were (−P), then rests at 0.
    await expect.poll(async () => Math.min(...(await readRiseSamples(page)))).toBeLessThanOrEqual(-P / 2);
    await expect.poll(async () => (await readRiseSamples(page)).at(-1) ?? Number.NaN).toBeCloseTo(0, 4);
    const samples = await stopRiseSampler(page);
    expect(Math.min(...samples)).toBeLessThanOrEqual(-P / 2);
    expect(samples.at(-1)!).toBeCloseTo(0, 4);
    await waitForCameraRest(page);
    expect(await cameraY(page)).toBeCloseTo(y0, 4);
    await shoot(page, testInfo, "ny-growth-spring-after");
  });
});
