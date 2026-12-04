import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID,
  CHRISTMAS_E2E_RING_PATH_NAME,
  CHRISTMAS_E2E_SCENE_BACKGROUND_RGB,
} from "./fixtures/christmasLookFixtures";
import { E2E_MAX_SHADER_PROGRAMS } from "./fixtures/perfAudit";
import { openChristmasTree } from "./helpers/christmas";
import { openChristmasTreeWithOrnaments, waitForOrnaments } from "./helpers/christmasOrnaments";
import { installSceneProbe, readProgramCount, readRenderInfo, sceneHasObject } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/** MFW-102: the Christmas winter look — DAY / NIGHT presets, the snowy plaza with its ring path (backlog 16.16). */
const SCENE = "[data-christmas-scene]";
const BANDS = 12;
const PRESETS = ["DAY", "NIGHT"] as const;
const TIERS = { HIGH: [8, 8], LOW: [2, 2] } as const;
const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function openAt(
  page: Page,
  size: { width: number; height: number },
  tier: keyof typeof TIERS,
  preset: (typeof PRESETS)[number],
  open: (page: Page) => Promise<unknown> = (p) => openChristmasTree(p, BANDS),
) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await installSceneProbe(page);
  await forceTier(page, TIERS[tier][0], TIERS[tier][1]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  await open(page);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-quality-tier", tier);
  await expect(scene).toHaveAttribute("data-light-preset", preset);
  await expect(scene).toHaveCSS("background-color", CHRISTMAS_E2E_SCENE_BACKGROUND_RGB[preset]);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}

for (const preset of PRESETS) {
  for (const tier of Object.keys(TIERS) as (keyof typeof TIERS)[]) {
    for (const size of SIZES) {
      test(`CW1 screenshot ${preset} ${tier} ${size.name}`, async ({ page }, testInfo) => {
        await openAt(page, size, tier, preset);
        expect(await sceneHasObject(page, CHRISTMAS_E2E_RING_PATH_NAME)).toBe(true);
        await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
        await twoFrames(page);
        const file = `christmas-winter-${preset}-${tier}-${size.name}.png`.toLowerCase();
        const path = testInfo.outputPath(file);
        await page.screenshot({ path });
        await testInfo.attach(file, { path, contentType: "image/png" });
      });
    }
  }
}

test("CW2 LOW programs stay within the cap and a DAY→NIGHT switch compiles none", async ({ page }) => {
  // The LOW ornament bodies (MFW-104, Lambert) are on screen, so their program counts towards the cap too.
  await openAt(page, SIZES[0], "LOW", "DAY", openChristmasTreeWithOrnaments);
  await waitForOrnaments(page, { bands: String(BANDS), lod: "low" });
  await twoFrames(page);
  const p1 = await readProgramCount(page);
  expect(p1).not.toBeNull();
  expect(p1!).toBeLessThanOrEqual(E2E_MAX_SHADER_PROGRAMS);
  await page.getByTestId(CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID).click();
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-light-preset", "NIGHT");
  await expect(scene).toHaveCSS("background-color", CHRISTMAS_E2E_SCENE_BACKGROUND_RGB.NIGHT);
  await twoFrames(page);
  expect(await readProgramCount(page)).toBe(p1);
});
