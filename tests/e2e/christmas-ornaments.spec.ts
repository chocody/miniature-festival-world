import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { CHRISTMAS_E2E_DROP_TO_LOW_FPS, recordsFpsOnly } from "./fixtures/christmasOrnamentFixtures";
import { E2E_PERF_TEST_TIMEOUT_MS } from "./fixtures/perfAudit";
import {
  measureRenderFps,
  openChristmasTreeWithOrnaments,
  travelUpToBand,
  waitForOrnaments,
} from "./helpers/christmasOrnaments";
import { installSceneProbe } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/**
 * MFW-104: the ornaments of the loaded bands on the tree (backlog 16.18). CE1 asserts FPS locally / in the loop verify and only
 * records it on GitHub Actions (recordsFpsOnly; owner decision 2026-12-02, docs/ci.md).
 */
const SCENE = "[data-christmas-scene]";
/** = TIER_MAX_RENDER_PIXELS.LOW (390 × 844): the documented LOW phone size. */
const PHONE = { width: 390, height: 844 } as const;
const TIERS = {
  HIGH: { memory: 8, cores: 8, bands: "12,11,10", lod: "medium" },
  LOW: { memory: 2, cores: 2, bands: "12", lod: "low" },
} as const;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test("CE1 LOW: the 12-band tree full of all six designs stays above the drop-to-LOW FPS (newest band and after travelling up)", async ({
  page,
}, testInfo) => {
  test.setTimeout(E2E_PERF_TEST_TIMEOUT_MS);
  await page.setViewportSize(PHONE);
  await installSceneProbe(page);
  await forceTier(page, TIERS.LOW.memory, TIERS.LOW.cores);
  await openChristmasTreeWithOrnaments(page);
  await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", "LOW");

  await waitForOrnaments(page, { bands: TIERS.LOW.bands, lod: TIERS.LOW.lod });
  const newest = await measureRenderFps(page);

  await travelUpToBand(page, 3);
  await waitForOrnaments(page, { bands: "3", lod: TIERS.LOW.lod });
  const travelled = await measureRenderFps(page);

  await testInfo.attach("christmas-ornaments-fps.json", {
    body: JSON.stringify({ threshold: CHRISTMAS_E2E_DROP_TO_LOW_FPS, newestBand: newest, band3: travelled }),
    contentType: "application/json",
  });
  if (recordsFpsOnly(process.env)) {
    testInfo.annotations.push({
      type: "fps (recorded, not asserted on GitHub Actions)",
      description: `newest band ${newest.toFixed(2)} fps, band 3 ${travelled.toFixed(2)} fps, threshold ${CHRISTMAS_E2E_DROP_TO_LOW_FPS}`,
    });
    return;
  }
  expect(newest).toBeGreaterThan(CHRISTMAS_E2E_DROP_TO_LOW_FPS);
  expect(travelled).toBeGreaterThan(CHRISTMAS_E2E_DROP_TO_LOW_FPS);
});

for (const preset of ["DAY", "NIGHT"] as const) {
  for (const tier of ["HIGH", "LOW"] as const) {
    test(`CE2 screenshot of a full band, ${preset} ${tier}`, async ({ page }, testInfo) => {
      const t = TIERS[tier];
      await page.setViewportSize(PHONE);
      await installSceneProbe(page);
      await forceTier(page, t.memory, t.cores);
      await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
      await openChristmasTreeWithOrnaments(page);
      await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", tier);
      await expect(page.locator(SCENE)).toHaveAttribute("data-light-preset", preset);
      await waitForOrnaments(page, { bands: t.bands, lod: t.lod });
      await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
      await twoFrames(page);
      const file = `christmas-ornaments-${preset.toLowerCase()}-${tier.toLowerCase()}.png`;
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}
