import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID } from "./fixtures/christmasLookFixtures";
import { CHRISTMAS_E2E_SNOWFALL_NAME } from "./fixtures/christmasSnowFixtures";
import { openChristmasTree } from "./helpers/christmas";
import { openChristmasCustomizer } from "./helpers/christmasCustomizer";
import { installSceneProbe, readRenderInfo, sceneHasObject, sceneObjectVisible } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/** MFW-123: gentle falling snow over the plaza (backlog 16.37). */
const SCENE = "[data-christmas-scene]";
const BANDS = 12;
const PRESETS = ["DAY", "NIGHT"] as const;
const TIERS = { HIGH: [8, 8], LOW: [2, 2] } as const;
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const SIZES = [PHONE, { name: "desktop", width: 1440, height: 900 }] as const;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function openAt(page: Page, size: { width: number; height: number }, tier: keyof typeof TIERS, preset: (typeof PRESETS)[number]) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await installSceneProbe(page);
  await forceTier(page, TIERS[tier][0], TIERS[tier][1]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  await openChristmasTree(page, BANDS);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-quality-tier", tier);
  await expect(scene).toHaveAttribute("data-light-preset", preset);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}

/** instanceMatrix.array[13] (y of flake 0) of the snowfall mesh; null without one. */
async function readFlakeY(page: Page): Promise<number | null> {
  return page.evaluate((name) => {
    const scene = (window as unknown as { __mfwProbe?: { scene: { traverse(f: (o: unknown) => void): void } | null } }).__mfwProbe?.scene;
    if (!scene) return null;
    let y: number | null = null;
    scene.traverse((o) => {
      const m = o as { name?: string; instanceMatrix?: { array: ArrayLike<number> } };
      if (y === null && m.name === name && m.instanceMatrix) y = m.instanceMatrix.array[13];
    });
    return y;
  }, CHRISTMAS_E2E_SNOWFALL_NAME);
}

for (const preset of PRESETS) {
  for (const size of SIZES) {
    test(`CS1 screenshot HIGH ${preset} ${size.name}`, async ({ page }, testInfo) => {
      await openAt(page, size, "HIGH", preset);
      await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_SNOWFALL_NAME)).toBe(true);
      await expect(page.locator(SCENE)).toHaveAttribute("data-snowfall", "falling");
      await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
      await twoFrames(page);
      const file = `christmas-snow-${preset}-${size.name}.png`.toLowerCase();
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}

test("CS2 LOW has no snow", async ({ page }) => {
  await openAt(page, PHONE, "LOW", "DAY");
  await expect(page.locator(SCENE)).toHaveAttribute("data-snowfall", "off");
  expect(await sceneHasObject(page, CHRISTMAS_E2E_SNOWFALL_NAME)).toBe(false);
});

test("CS3 HIGH snow falls (the idle redraw moves it)", async ({ page }) => {
  await openAt(page, PHONE, "HIGH", "DAY");
  await expect.poll(() => readFlakeY(page)).not.toBeNull();
  const y0 = await readFlakeY(page);
  await expect.poll(() => readFlakeY(page)).not.toBe(y0);
});

test("CS5 (MFW-160) the snow keeps falling while an ornament is picked, without touching it", async ({ page }) => {
  await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
  await openChristmasCustomizer(page);
  await expect(page.locator(SCENE)).toHaveAttribute("data-snowfall", "falling");
  await expect.poll(() => readFlakeY(page)).not.toBeNull();
  const y0 = await readFlakeY(page);
  await expect.poll(() => readFlakeY(page)).not.toBe(y0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("CS4 the snow is drawn but static", async ({ page }) => {
    await openAt(page, PHONE, "HIGH", "DAY");
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-reduced-motion", "true");
    await expect(scene).toHaveAttribute("data-snowfall", "static");
    await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_SNOWFALL_NAME)).toBe(true);
    const y0 = await readFlakeY(page);
    expect(y0).not.toBeNull();
    await page.getByTestId(CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID).click();
    await expect(scene).toHaveAttribute("data-light-preset", "NIGHT");
    await twoFrames(page);
    await twoFrames(page);
    expect(await readFlakeY(page)).toBe(y0);
  });
});
