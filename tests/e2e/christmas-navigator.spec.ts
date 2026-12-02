import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_BAND_COUNT } from "./fixtures/christmasFixtures";
import { readCamera } from "./helpers/cameraProbe";
import { openChristmasTree } from "./helpers/christmas";
import {
  CHRISTMAS_E2E_NAV_DOWN,
  CHRISTMAS_E2E_NAV_MIN_TARGET_PX,
  CHRISTMAS_E2E_NAV_UP,
  seedChristmasOwnBands,
  seededCreationId,
} from "./helpers/christmasNavigator";
import { installSceneProbe } from "./helpers/sceneProbe";

/** MFW-110 (backlog 16.24): the vertical band navigator and height gauge on the 12-band Christmas fixture. */
const SCENE = "[data-christmas-scene]";
const NAV = '[data-testid="zone-navigator"]';
const GAUGE = '[data-testid="band-gauge"]';
const N = CHRISTMAS_E2E_BAND_COUNT;

const up = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP });
const down = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_NAV_DOWN });
const expectBand = (page: Page, band: number, timeout?: number) =>
  expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(band), { timeout });
async function cameraY(page: Page): Promise<number> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!.y;
}

test.beforeEach(async ({ page }) => {
  await installSceneProbe(page);
});

test.describe("reduced motion (instant cut)", () => {
  test.use({ reducedMotion: "reduce" });

  test("CN1 up and down move the band, the nav, the gauge and the camera", async ({ page }) => {
    await openChristmasTree(page, N);
    const nav = page.locator(NAV);
    await expect(nav).toHaveAttribute("data-nav-variant", "vertical");
    await expect(nav).toHaveAttribute("data-zone-id", String(N));
    await expect(down(page)).toBeDisabled();
    await expect(up(page)).toBeEnabled();
    const before = await cameraY(page);
    await up(page).click();
    await expectBand(page, N - 1);
    await expect(nav).toHaveAttribute("data-zone-id", String(N - 1));
    await expect(page.locator(GAUGE)).toHaveAttribute("data-band", String(N - 1));
    await expect(down(page)).toBeEnabled();
    await expect.poll(() => cameraY(page)).toBeGreaterThan(before);
    await down(page).click();
    await expectBand(page, N);
  });

  test("CN2 up to the star band: up disabled, higher camera, thumb at the top", async ({ page }) => {
    await openChristmasTree(page, N);
    const atNewest = await cameraY(page);
    for (let band = N - 1; band >= 1; band--) {
      await up(page).click();
      await expectBand(page, band);
    }
    await expect(up(page)).toBeDisabled();
    await expect(down(page)).toBeEnabled();
    await expect.poll(() => cameraY(page)).toBeGreaterThan(atNewest);
    await expect(page.getByTestId("band-gauge-thumb")).toHaveAttribute("style", /top:\s*0%/);
  });

  test("CN3 one band: the navigator is hidden", async ({ page }) => {
    await openChristmasTree(page, 1);
    await expect(page.locator(NAV)).toBeHidden();
    await expect(up(page)).toHaveCount(0);
    await expect(down(page)).toHaveCount(0);
    await expect(page.locator(GAUGE)).toHaveCount(0);
  });

  test("CN4 own bands are marked from the local vault, no ids in the DOM", async ({ page }) => {
    await seedChristmasOwnBands(page, [3, 9]);
    await openChristmasTree(page, N);
    const gauge = page.locator(GAUGE);
    await expect(gauge).toHaveAttribute("data-owned-bands", "3,9");
    await expect(gauge).toHaveAttribute("data-band", String(N));
    const marks = page.getByTestId("band-gauge-mark");
    await expect(marks).toHaveCount(2);
    await expect(marks.nth(0)).toHaveAttribute("data-band", "3");
    await expect(marks.nth(1)).toHaveAttribute("data-band", "9");
    await up(page).click();
    await expect(gauge).toHaveAttribute("data-band", String(N - 1));
    await expect(gauge).toHaveAttribute("data-owned-bands", "3,9");
    const html = await gauge.evaluate((el) => el.outerHTML);
    for (const band of [3, 9]) expect(html).not.toContain(seededCreationId(band));
  });

  for (const size of [
    { name: "phone", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ]) {
    test(`CN5 touch targets and no clipping at ${size.name}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openChristmasTree(page, N);
      const boxes = [];
      for (const button of [up(page), down(page)]) {
        const box = await button.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(CHRISTMAS_E2E_NAV_MIN_TARGET_PX);
        expect(box!.height).toBeGreaterThanOrEqual(CHRISTMAS_E2E_NAV_MIN_TARGET_PX);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
        expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
        boxes.push(box!);
      }
      const slot = await page.locator('[data-overlay-slot="top"]').evaluate((el) => ({
        scroll: el.scrollHeight,
        client: el.clientHeight,
      }));
      expect(slot.scroll).toBeLessThanOrEqual(slot.client);
      const gauge = await page.locator(GAUGE).boundingBox();
      expect(gauge).not.toBeNull();
      expect(gauge!.height).toBeGreaterThan(0);
      for (const b of boxes) {
        const apart = gauge!.y + gauge!.height <= b.y || b.y + b.height <= gauge!.y;
        expect(apart).toBe(true);
      }
    });
  }
});

test("CN6 default motion: one up click flies to the next band", async ({ page }) => {
  await openChristmasTree(page, N);
  await up(page).click();
  await expectBand(page, N - 1, 20_000);
});
