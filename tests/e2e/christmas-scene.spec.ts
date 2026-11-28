import { expect, test, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_GIFT_PILE_ANCHOR_NAME,
  CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY,
  CHRISTMAS_E2E_RIVER_CHUNK_MARKER,
  CHRISTMAS_E2E_SCENE_CANVAS_LABEL,
} from "./fixtures/christmasFixtures";
import { openChristmasTree } from "./helpers/christmas";
import { installSceneProbe, readRenderInfo, sceneHasObject } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/** MFW-100: the Christmas scene shell and the placeholder tree (backlog 16.14). */
const SCENE = "[data-christmas-scene]";
const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
const BANDS = [1, 3, 12] as const;
const MOUNTED: Record<(typeof BANDS)[number], string> = { 1: "1", 3: "3,2,1", 12: "12,11,10" };

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test("CS1 the Christmas scene chunk loads without the river chunk", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text().catch(() => ""));
  });
  await openChristmasTree(page, 12);
  await expect(page.locator("canvas")).toHaveCount(1);
  const bodies = await Promise.all(scripts);
  expect(bodies.some((b) => b.includes(CHRISTMAS_E2E_SCENE_CANVAS_LABEL))).toBe(true);
  expect(bodies.filter((b) => b.includes(CHRISTMAS_E2E_RIVER_CHUNK_MARKER))).toHaveLength(0);
});

for (const n of BANDS) {
  test(`CS2 ${n} band(s): only the bands in view plus the margin are mounted`, async ({ page }) => {
    await openChristmasTree(page, n);
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-tree-mounted-bands", MOUNTED[n]);
    await expect(scene).toHaveAttribute("data-tree-current-band", String(n));
  });
}

for (const size of SIZES) {
  for (const n of BANDS) {
    test(`CS3 screenshot ${size.name} ${n} band(s)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await installSceneProbe(page);
      await forceTier(page, 8, 8); // HIGH
      await page.addInitScript(([key]) => localStorage.setItem(key, "DAY"), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY] as const);
      await openChristmasTree(page, n);
      await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", "HIGH");
      await expect(page.locator(SCENE)).toHaveAttribute("data-light-preset", "DAY");
      await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
      await twoFrames(page);
      expect(await sceneHasObject(page, CHRISTMAS_E2E_GIFT_PILE_ANCHOR_NAME)).toBe(true);
      await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
      await twoFrames(page);
      const file = `christmas-tree-${size.name}-${n}b.png`;
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}
