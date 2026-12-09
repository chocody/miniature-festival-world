import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { E2E_ROTATE_STEP_RAD, E2E_ZOOM_STEP } from "./fixtures/christmasCustomizerFixtures";
import {
  E2E_CLASSIC_FULL_URL,
  E2E_NEW_YEAR_HERO_BASE_SCALE,
  E2E_NEW_YEAR_ROTATE_RIGHT_LABEL,
  E2E_NEW_YEAR_ZOOM_IN_LABEL,
  E2E_STAR_DESIGN_IDS,
  E2E_STAR_DESIGN_LABELS,
  E2E_STAR_GROUP_LABEL,
} from "./fixtures/newYearCustomizerFixtures";
import { openNewYearCustomizer, readHeroStarDesigns, readNewYearHeroPose } from "./helpers/newYearCustomizer";
import { E2E_MIN_TOUCH_TARGET_PX } from "./helpers/sceneProbe";

/**
 * MFW-140 (backlog 17.15): the three-star picker and the hero with rotate and zoom, in the night-only New Year viewport. Every check
 * polls an attribute or the probe. The `new-year-*` name is the one 17.3's Playwright project will claim; until then it runs in the
 * default project (`?event=` works there, MFW-127).
 */
test.use({ hasTouch: true });

const SIZES = [
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "1440x900", width: 1440, height: 900 },
] as const;
const root = (page: Page) => page.locator("[data-flow-state]");
const scene = (page: Page) => page.locator("[data-new-year-scene]");
const tile = (page: Page, id: (typeof E2E_STAR_DESIGN_IDS)[number]) =>
  page.getByRole("button", { name: E2E_STAR_DESIGN_LABELS[id], exact: true });
const group = (page: Page) => page.getByRole("group", { name: E2E_STAR_GROUP_LABEL });
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

for (const size of SIZES) {
  test(`NY1 ${size.name}: three star tiles, 44 px targets, inside the panel and the screen`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openNewYearCustomizer(page);
    const buttons = group(page).getByRole("button");
    await expect(buttons).toHaveCount(3);
    expect(await buttons.evaluateAll((els) => els.map((e) => e.getAttribute("data-design-id")))).toEqual([...E2E_STAR_DESIGN_IDS]);
    const panel = (await page.getByTestId("customizer-panel").boundingBox())!;
    for (let i = 0; i < 3; i++) {
      const box = (await buttons.nth(i).boundingBox())!;
      expect(Math.round(box.width)).toBeGreaterThanOrEqual(E2E_MIN_TOUCH_TARGET_PX);
      expect(Math.round(box.height)).toBeGreaterThanOrEqual(E2E_MIN_TOUCH_TARGET_PX);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.x).toBeGreaterThanOrEqual(panel.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width + 0.5);
      expect(await buttons.nth(i).innerText()).toBe("");
    }
    const overflow = await page.getByTestId("customizer-panel").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("NY2 tapping the sparkle presses it and shows the sparkle hero", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearCustomizer(page);
  await tile(page, "star_sparkle_01").tap();
  await expect(tile(page, "star_sparkle_01")).toHaveAttribute("aria-pressed", "true");
  await expect(tile(page, "star_classic_01")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual(["star_sparkle_01"]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("NY3 all three tiles are reachable at 360x640; the classic loads its GLB", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const classicResponse = page.waitForResponse((r) => r.url().endsWith(E2E_CLASSIC_FULL_URL));
  await openNewYearCustomizer(page);
  expect((await classicResponse).status()).toBe(200);
  await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual(["star_classic_01"]);
  for (const id of ["star_comet_01", "star_sparkle_01", "star_classic_01"] as const) {
    await tile(page, id).tap();
    await expect(tile(page, id)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual([id]);
  }
});

test("NY4 the rotate and zoom buttons move the hero", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearCustomizer(page);
  await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual(["star_classic_01"]);
  await page.getByRole("button", { name: E2E_NEW_YEAR_ROTATE_RIGHT_LABEL }).tap();
  await expect.poll(async () => Math.abs(((await readNewYearHeroPose(page))?.yaw ?? 0) - E2E_ROTATE_STEP_RAD)).toBeLessThan(1e-6);
  await page.getByRole("button", { name: E2E_NEW_YEAR_ZOOM_IN_LABEL }).tap();
  await expect
    .poll(async () => Math.abs(((await readNewYearHeroPose(page))?.scale ?? 0) - E2E_NEW_YEAR_HERO_BASE_SCALE * E2E_ZOOM_STEP))
    .toBeLessThan(1e-6);
});

test("NY5 a mouse drag rotates the hero; closing removes it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNewYearCustomizer(page);
  await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual(["star_classic_01"]);
  await page.mouse.move(720, 300);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(720 + i * 10, 300);
  await page.mouse.up();
  await expect.poll(async () => (await readNewYearHeroPose(page))?.yaw ?? 0).toBeGreaterThan(0.3);
  await expect(scene(page)).toHaveAttribute("data-scene-input", "ROTATE_KRATHONG");
  await page.getByTestId("customizer-close").click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect.poll(() => readHeroStarDesigns(page)).toEqual([]);
});

test("NY6 the scene is NIGHT and the day / night switch is absent", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearCustomizer(page);
  await expect(scene(page)).toHaveAttribute("data-light-preset", "NIGHT");
  await expect(page.locator('[data-testid="day-night-toggle"]')).toHaveCount(0);
});

test("NY7 a stored DAY preference does not change the New Year scene", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(([key]) => localStorage.setItem(key, "DAY"), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY] as const);
  await openNewYearCustomizer(page);
  await expect(scene(page)).toHaveAttribute("data-light-preset", "NIGHT");
  await expect(page.locator('[data-testid="day-night-toggle"]')).toHaveCount(0);
});

for (const size of SIZES) {
  test(`NY8 screenshot ${size.name} NIGHT`, async ({ page }, testInfo) => {
    test.slow();
    await page.setViewportSize({ width: size.width, height: size.height });
    await openNewYearCustomizer(page);
    await tile(page, "star_sparkle_01").tap();
    await expect.poll(() => readHeroStarDesigns(page), { timeout: 20_000 }).toEqual(["star_sparkle_01"]);
    await expect(scene(page)).toHaveAttribute("data-light-preset", "NIGHT");
    await twoFrames(page);
    const file = `new-year-customizer-${size.name}-night.png`;
    const path = testInfo.outputPath(file);
    await page.screenshot({ path });
    await testInfo.attach(file, { path, contentType: "image/png" });
  });
}
