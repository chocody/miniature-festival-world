import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID } from "./fixtures/christmasLookFixtures";
import { CHRISTMAS_E2E_TREE_BULB_COUNT } from "./fixtures/christmasTreeLightFixtures";
import { openChristmasTree } from "./helpers/christmas";
import { frontOrnamentIds, openInspectTree, readOrnamentPoint } from "./helpers/christmasOrnamentInspect";
import { locateBareTree, readRenderedFrames, readTreeLights } from "./helpers/christmasTreeLights";
import { installSceneProbe, waitForCameraRest } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/** MFW-169: fairy lights around the Christmas tree and the wave a tap on it sends up (backlog 16.47). */
const SCENE = "[data-christmas-scene]";
const BANDS = 12;
const TIERS = { HIGH: [8, 8], LOW: [2, 2] } as const;
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const SIZES = [PHONE, { name: "desktop", width: 1440, height: 900 }] as const;
type Preset = "DAY" | "NIGHT";

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function openAt(page: Page, size: { width: number; height: number }, tier: keyof typeof TIERS, preset: Preset) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await installSceneProbe(page);
  await forceTier(page, TIERS[tier][0], TIERS[tier][1]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  await openChristmasTree(page, BANDS);
  await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", tier);
  await expect(page.locator(SCENE)).toHaveAttribute("data-light-preset", preset);
  await expect.poll(async () => (await readTreeLights(page))?.bulbs ?? 0).toBe(CHRISTMAS_E2E_TREE_BULB_COUNT);
  await twoFrames(page);
}

for (const preset of ["DAY", "NIGHT"] as const) {
  for (const size of SIZES) {
    test(`TL1 screenshot ${preset} ${size.name}: lit at night, plain by day`, async ({ page }, testInfo) => {
      await openAt(page, size, "HIGH", preset);
      expect(await readTreeLights(page)).toMatchObject({ lit: preset === "NIGHT" ? 1 : 0, boost: 0 });
      const file = `christmas-tree-lights-${preset}-${size.name}.png`.toLowerCase();
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}

test("TL2 LOW has the lights too; a DAY → NIGHT switch lights them", async ({ page }) => {
  await openAt(page, PHONE, "LOW", "DAY");
  expect((await readTreeLights(page))!.lit).toBe(0);
  await page.getByTestId(CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID).click();
  await expect.poll(async () => (await readTreeLights(page))!.lit).toBe(1);
});

test("TL3 a tap on the tree sends one wave that ends; a drag sends none", async ({ page }) => {
  await openAt(page, PHONE, "HIGH", "NIGHT");
  const scene = page.locator(SCENE);
  const at = await locateBareTree(page);
  expect(at).not.toBeNull();
  await page.mouse.move(at!.x, at!.y);
  await page.mouse.down();
  await page.mouse.move(at!.x + 60, at!.y, { steps: 6 });
  await page.mouse.up();
  await waitForCameraRest(page);
  await expect(scene).not.toHaveAttribute("data-tree-light-waves", /.*/);

  await page.mouse.click(at!.x, at!.y);
  await expect(scene).toHaveAttribute("data-tree-light-waves", "1");
  await expect.poll(async () => (await readTreeLights(page))?.boost ?? 0).toBeGreaterThan(0);
  await expect(scene).toHaveAttribute("data-tree-light-wave", "idle");
  expect((await readTreeLights(page))!.boost).toBe(0);
  await expect(scene).toHaveAttribute("data-tree-light-waves", "1");
});

test("TL4 an ornament keeps its own tap: its wish opens and no wave starts", async ({ page }) => {
  await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
  await openInspectTree(page, "NIGHT");
  const [id] = await frontOrnamentIds(page, 1);
  const p = (await readOrnamentPoint(page, id))!;
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId("wish-bubble")).toBeVisible();
  await expect(page.locator(SCENE)).not.toHaveAttribute("data-tree-light-waves", /.*/);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("TL5 a tap brightens every light at once, then they go back and nothing redraws", async ({ page }) => {
    await openAt(page, PHONE, "HIGH", "NIGHT");
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-reduced-motion", "true");
    const at = await locateBareTree(page);
    await page.mouse.click(at!.x, at!.y);
    await expect(scene).toHaveAttribute("data-tree-light-waves", "1");
    await expect(scene).toHaveAttribute("data-tree-light-wave", "idle");
    expect((await readTreeLights(page))!.boost).toBe(0);
    await waitForCameraRest(page);
    const frame = await readRenderedFrames(page);
    await page.waitForTimeout(500);
    expect(await readRenderedFrames(page)).toBe(frame);
  });
});
