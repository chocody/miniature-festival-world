import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { CHRISTMAS_E2E_SKIRT_BAND_HEIGHT } from "./fixtures/christmasGrowthFixtures";
import { readCamera } from "./helpers/cameraProbe";
import {
  openGrowingChristmasTree,
  readRiseSamples,
  startRiseSampler,
  stopRiseSampler,
} from "./helpers/christmasGrowth";
import { CHRISTMAS_E2E_NAV_DOWN, CHRISTMAS_E2E_NAV_UP } from "./helpers/christmasNavigator";
import { installSceneProbe, waitForCameraRest } from "./helpers/sceneProbe";

/**
 * MFW-109 (backlog 16.23): the fixture directory grows from 3 to 4 bands while the visitor looks at the tree. A newest-band viewer
 * ends on the new newest band without the camera moving; anyone else keeps their depth (the camera rises with the tree). With
 * motion on the tree springs up from where it was.
 */
const SCENE = "[data-christmas-scene]";
const S = CHRISTMAS_E2E_SKIRT_BAND_HEIGHT;

const up = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP });
const down = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_NAV_DOWN });
const expectBand = (page: Page, band: number) =>
  expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(band));
const expectBandCount = (page: Page, n: number) => expect(page.locator(SCENE)).toHaveAttribute("data-tree-band-count", String(n));
async function cameraY(page: Page): Promise<number> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!.y;
}
async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.beforeEach(async ({ page }) => {
  await installSceneProbe(page);
});

test.describe("reduced motion (instant)", () => {
  test.use({ reducedMotion: "reduce" });

  test("EG1 a viewer at the newest band ends on the new newest band; the camera and the tree do not move", async ({
    page,
  }, testInfo) => {
    const dir = await openGrowingChristmasTree(page, 3);
    await up(page).click();
    await expectBand(page, 2);
    dir.parkNext();
    dir.setCount(4);
    await down(page).click();
    await expectBand(page, 3);
    await dir.waitForParked();
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "growth-newest-before");
    await startRiseSampler(page);
    await dir.releaseParked();
    await expectBandCount(page, 4);
    await expectBand(page, 4);
    expect(await cameraY(page)).toBeCloseTo(y0, 6);
    await expect.poll(async () => (await readRiseSamples(page)).length).toBeGreaterThan(0);
    const samples = await stopRiseSampler(page);
    for (const y of samples) expect(y).toBe(0);
    await shoot(page, testInfo, "growth-newest-after");
  });

  test("EG2 a viewer on another band keeps their depth: the camera rises with the tree by one band", async ({ page }, testInfo) => {
    const dir = await openGrowingChristmasTree(page, 3);
    dir.parkNext();
    dir.setCount(4);
    await up(page).click();
    await expectBand(page, 2);
    await dir.waitForParked();
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "growth-keep-before");
    await dir.releaseParked();
    await expectBandCount(page, 4);
    await expect.poll(() => cameraY(page)).toBeCloseTo(y0 + S, 6);
    await expectBand(page, 2);
    await shoot(page, testInfo, "growth-keep-after");
  });
});

test.describe("motion on (spring)", () => {
  test.use({ reducedMotion: "no-preference" });

  test("EG3 a newest-band viewer stays put while the tree springs up from where it was", async ({ page }, testInfo) => {
    const dir = await openGrowingChristmasTree(page, 3);
    await up(page).click();
    await expectBand(page, 2);
    await waitForCameraRest(page);
    dir.parkNext();
    dir.setCount(4);
    await down(page).click();
    await expectBand(page, 3);
    await dir.waitForParked();
    await waitForCameraRest(page);
    const y0 = await cameraY(page);
    await shoot(page, testInfo, "growth-spring-before");
    await startRiseSampler(page);
    await dir.releaseParked();
    await expectBandCount(page, 4);
    await expectBand(page, 4);
    // The spring starts where the tree was (−S), then rests at 0.
    await expect.poll(async () => Math.min(...(await readRiseSamples(page)))).toBeLessThanOrEqual(-S / 2);
    await expect.poll(async () => (await readRiseSamples(page)).at(-1) ?? Number.NaN).toBeCloseTo(0, 4);
    const samples = await stopRiseSampler(page);
    expect(Math.min(...samples)).toBeLessThanOrEqual(-S / 2);
    expect(samples.at(-1)!).toBeCloseTo(0, 4);
    await waitForCameraRest(page);
    expect(await cameraY(page)).toBeCloseTo(y0, 4);
    await shoot(page, testInfo, "growth-spring-after");
  });
});
