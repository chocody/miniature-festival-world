import { expect, test, type Page } from "@playwright/test";
import { E2E_NEW_YEAR_VILLAGE_OBJECT_NAMES as N } from "./fixtures/newYearSceneFixtures";
import { openNewYearPlaza } from "./helpers/newYearScene";
import { sceneHasObject } from "./helpers/sceneProbe";

/**
 * MFW-136 (backlog 17.11): the snow-free ring village around the New Year plaza. Runs in the `new-year` Playwright project.
 * Every check polls the scene probe (SwiftShader is slow).
 */
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function shoot(page: Page, testInfo: Parameters<Parameters<typeof test>[2]>[1], file: string) {
  await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
  await twoFrames(page);
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

test("NYV1 HIGH: every village object is in the scene", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  for (const name of Object.values(N)) {
    await expect.poll(() => sceneHasObject(page, name), { message: name }).toBe(true);
  }
});

test("NYV2 LOW: shells, lamp heads and clumps are present; no villagers", async ({ page }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "LOW" });
  for (const name of [N.root, N.houseShells, N.lampHeads, N.pineClumps]) {
    await expect.poll(() => sceneHasObject(page, name), { message: name }).toBe(true);
  }
  for (const name of [N.villagerBodies, N.villagerHeads, N.villagerHats]) {
    expect(await sceneHasObject(page, name), name).toBe(false);
  }
  await shoot(page, testInfo, "new-year-village-low-phone.png");
});

test("NYV3 HIGH screenshots on a phone and a desktop", async ({ page, context }, testInfo) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  await expect.poll(() => sceneHasObject(page, N.villagerHats)).toBe(true);
  await shoot(page, testInfo, "new-year-village-high-phone.png");
  const desktop = await context.newPage(); // openNewYearPlaza must run before any other goto of its page
  await desktop.setViewportSize({ width: 1440, height: 900 });
  await openNewYearPlaza(desktop, { zoneCount: 6, tier: "HIGH" });
  await shoot(desktop, testInfo, "new-year-village-high-desktop.png");
});
