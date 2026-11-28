import { expect, test, type Page } from "@playwright/test";
import {
  E2E_HERO_BASE_SCALE,
  E2E_ORNAMENT_DESIGN_IDS,
  E2E_ORNAMENT_DESIGN_LABELS,
  E2E_ORNAMENT_GROUP_LABEL,
  E2E_ROTATE_RIGHT_LABEL,
  E2E_ROTATE_STEP_RAD,
  E2E_STOCKING_FULL_URL,
  E2E_ZOOM_IN_LABEL,
  E2E_ZOOM_STEP,
} from "./fixtures/christmasCustomizerFixtures";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { openChristmasCustomizer, readHeroOrnamentDesigns, readHeroPose } from "./helpers/christmasCustomizer";
import { E2E_MIN_TOUCH_TARGET_PX } from "./helpers/sceneProbe";

/** MFW-106 (backlog 16.20): the six-ornament picker and the hero with rotate and zoom. Every check polls an attribute or the probe. */
test.use({ hasTouch: true });

const SIZES = [
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "1440x900", width: 1440, height: 900 },
] as const;
const root = (page: Page) => page.locator("[data-flow-state]");
const tile = (page: Page, id: (typeof E2E_ORNAMENT_DESIGN_IDS)[number]) =>
  page.getByRole("button", { name: E2E_ORNAMENT_DESIGN_LABELS[id], exact: true });
const group = (page: Page) => page.getByRole("group", { name: E2E_ORNAMENT_GROUP_LABEL });
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

for (const size of SIZES) {
  test(`CZ1 ${size.name}: six ornament tiles, 44 px targets, inside the panel and the screen`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openChristmasCustomizer(page);
    const buttons = group(page).getByRole("button");
    await expect(buttons).toHaveCount(6);
    expect(await buttons.evaluateAll((els) => els.map((e) => e.getAttribute("data-design-id")))).toEqual([...E2E_ORNAMENT_DESIGN_IDS]);
    const panel = (await page.getByTestId("customizer-panel").boundingBox())!;
    for (let i = 0; i < 6; i++) {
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

test("CZ2 tapping the stocking presses it and shows the stocking hero", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openChristmasCustomizer(page);
  const stockingResponse = page.waitForResponse((r) => r.url().endsWith(E2E_STOCKING_FULL_URL));
  await tile(page, "stocking_01").tap();
  await expect(tile(page, "stocking_01")).toHaveAttribute("aria-pressed", "true");
  await expect(tile(page, "ball_01")).toHaveAttribute("aria-pressed", "false");
  expect((await stockingResponse).status()).toBe(200);
  await expect.poll(() => readHeroOrnamentDesigns(page), { timeout: 20_000 }).toEqual(["stocking_01"]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("CZ3 all six tiles are reachable at 360x640", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openChristmasCustomizer(page);
  for (const id of E2E_ORNAMENT_DESIGN_IDS) {
    await tile(page, id).tap();
    await expect(tile(page, id)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => readHeroOrnamentDesigns(page), { timeout: 20_000 }).toEqual([id]);
  }
});

test("CZ4 the rotate and zoom buttons move the hero", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openChristmasCustomizer(page);
  await expect.poll(() => readHeroOrnamentDesigns(page), { timeout: 20_000 }).toEqual(["ball_01"]);
  await page.getByRole("button", { name: E2E_ROTATE_RIGHT_LABEL }).tap();
  await expect.poll(async () => Math.abs(((await readHeroPose(page))?.yaw ?? 0) - E2E_ROTATE_STEP_RAD)).toBeLessThan(1e-6);
  await page.getByRole("button", { name: E2E_ZOOM_IN_LABEL }).tap();
  await expect
    .poll(async () => Math.abs(((await readHeroPose(page))?.scale ?? 0) - E2E_HERO_BASE_SCALE * E2E_ZOOM_STEP))
    .toBeLessThan(1e-6);
});

test("CZ5 a mouse drag rotates the hero; closing removes it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openChristmasCustomizer(page);
  await expect.poll(() => readHeroOrnamentDesigns(page), { timeout: 20_000 }).toEqual(["ball_01"]);
  await page.mouse.move(720, 300);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(720 + i * 10, 300);
  await page.mouse.up();
  await expect.poll(async () => (await readHeroPose(page))?.yaw ?? 0).toBeGreaterThan(0.3);
  await expect(page.locator("[data-christmas-scene]")).toHaveAttribute("data-scene-input", "ROTATE_KRATHONG");
  await page.getByTestId("customizer-close").click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect.poll(() => readHeroOrnamentDesigns(page)).toEqual([]);
});

for (const size of SIZES) {
  test(`CZ6 screenshots ${size.name} DAY and NIGHT`, async ({ page }, testInfo) => {
    test.slow();
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.addInitScript(([key]) => localStorage.setItem(key, "DAY"), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY] as const);
    await openChristmasCustomizer(page);
    await tile(page, "stocking_01").tap();
    await expect.poll(() => readHeroOrnamentDesigns(page), { timeout: 20_000 }).toEqual(["stocking_01"]);
    const scene = page.locator("[data-christmas-scene]");
    await expect(scene).toHaveAttribute("data-light-preset", "DAY");
    await twoFrames(page);
    const shoot = async (suffix: string) => {
      const file = `christmas-customizer-${size.name}-${suffix}.png`;
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    };
    await shoot("day");
    await page.locator('[data-testid="day-night-toggle"]').click();
    await expect(scene).toHaveAttribute("data-light-preset", "NIGHT");
    await twoFrames(page);
    await shoot("night");
  });
}
