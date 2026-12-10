import { expect, test, type Page } from "@playwright/test";
import {
  E2E_NEW_YEAR_LAUNCHPAD_COUNT,
  E2E_NEW_YEAR_PLAZA_FX_NAMES,
  E2E_SCENE_CONFETTI_NAME,
  E2E_SCENE_FIREWORKS_NAME,
} from "./fixtures/newYearPlazaFxFixtures";
import { locateNewYearFxTargets, readSculptureEmissiveIntensity } from "./helpers/newYearPlazaFx";
import { openNewYearPlaza } from "./helpers/newYearScene";
import { sceneHasObject, sceneObjectVisible, type ScreenPoint } from "./helpers/sceneProbe";

/**
 * MFW-149 (backlog 17.24): tap a launchpad to fire; tap the "2027" to make it glow and rain confetti. Runs in the `new-year`
 * Playwright project. Every check polls DOM attributes or the scene probe right after the click (SwiftShader is slow); nothing waits
 * for an animation by time.
 */
const SCENE = "[data-new-year-scene]";

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function shoot(page: Page, testInfo: Parameters<Parameters<typeof test>[2]>[1], file: string) {
  await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
  await twoFrames(page);
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

async function tap(page: Page, point: ScreenPoint | null, what: string): Promise<void> {
  expect(point, what).not.toBeNull();
  await page.mouse.click(point!.x, point!.y);
}

test("NYFX1 HIGH: a pad tap launches a firework (phone and desktop screenshots)", async ({ page, context }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  await expect.poll(() => sceneHasObject(page, E2E_NEW_YEAR_PLAZA_FX_NAMES.launchpads)).toBe(true);
  const targets = await locateNewYearFxTargets(page);
  expect(targets.pads).toHaveLength(E2E_NEW_YEAR_LAUNCHPAD_COUNT);
  targets.pads.forEach((p, i) => expect(p, `pad ${i}`).not.toBeNull());
  await tap(page, targets.pads[0], "pad 0");
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-new-year-fx", "firework");
  await expect(scene).toHaveAttribute("data-new-year-fx-count", "1");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_FIREWORKS_NAME)).toBe(true);
  await shoot(page, testInfo, "new-year-launchpad-high-phone.png");

  const desktop = await context.newPage(); // openNewYearPlaza must run before any other goto of its page
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await openNewYearPlaza(desktop, { zoneCount: 6, tier: "HIGH" });
  const wide = await locateNewYearFxTargets(desktop);
  await tap(desktop, wide.pads[3], "desktop pad 3");
  await expect(desktop.locator(SCENE)).toHaveAttribute("data-new-year-fx", "firework");
  await expect.poll(() => sceneObjectVisible(desktop, E2E_SCENE_FIREWORKS_NAME)).toBe(true);
  await shoot(desktop, testInfo, "new-year-launchpad-high-desktop.png");
});

test("NYFX2 HIGH: a sculpture tap glows the 2027 and rains confetti", async ({ page }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  const targets = await locateNewYearFxTargets(page);
  await tap(page, targets.sculpture, "sculpture");
  await expect(page.locator(SCENE)).toHaveAttribute("data-new-year-fx", "sculpture");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_CONFETTI_NAME)).toBe(true);
  await expect.poll(async () => (await readSculptureEmissiveIntensity(page)) ?? 0).toBeGreaterThan(0);
  await shoot(page, testInfo, "new-year-sculpture-glow-high-phone.png");
});

test("NYFX3 LOW: a pad tap, then a sculpture tap", async ({ page }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "LOW" });
  const targets = await locateNewYearFxTargets(page);
  await tap(page, targets.pads[1], "pad 1");
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-new-year-fx", "firework");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_FIREWORKS_NAME)).toBe(true);
  await tap(page, targets.sculpture, "sculpture");
  await expect(scene).toHaveAttribute("data-new-year-fx", "sculpture");
  await expect(scene).toHaveAttribute("data-new-year-fx-count", "2");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_CONFETTI_NAME)).toBe(true);
  await shoot(page, testInfo, "new-year-sculpture-glow-low-phone.png");
});

test("NYFX4 MFW-164: no sky launch switch; a pad firework rises with twinkling stars (screenshot)", async ({ page }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  await expect(page.getByTestId("sky-launch-switch")).toHaveCount(0);
  await expect.poll(() => sceneHasObject(page, E2E_NEW_YEAR_PLAZA_FX_NAMES.launchpads)).toBe(true);
  const targets = await locateNewYearFxTargets(page);
  await tap(page, targets.pads[0], "pad 0");
  await expect(page.locator(SCENE)).toHaveAttribute("data-new-year-fx", "firework");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_FIREWORKS_NAME)).toBe(true);
  await shoot(page, testInfo, "new-year-rising-stars.png");
});
