import { expect, test, type Page } from "@playwright/test";
import { NEW_YEAR_E2E_NAV_DOWN, NEW_YEAR_E2E_NAV_MIN_TARGET_PX, NEW_YEAR_E2E_NAV_UP } from "./fixtures/newYearFindMyFixtures";
import { E2E_NEW_YEAR_ALL_ZONES } from "./fixtures/newYearStarFixtures";
import { newYearE2eItemId } from "./fixtures/newYearFixtures";
import { readCamera } from "./helpers/cameraProbe";
import { seedNewYearOwnStars } from "./helpers/newYearFindMy";
import { openNewYearSky } from "./helpers/newYearSkyCamera";
import { openNewYearStarSky } from "./helpers/newYearStars";

/**
 * MFW-144 (backlog 17.19): the vertical zone navigator and height gauge on the 6-zone New Year sky (LOW tier). ▲ goes to an older
 * constellation (a higher zone camera), ▼ to the newest. Polls DOM and probe values only (SwiftShader is slow).
 */
const SCENE = "[data-new-year-scene]";
const NAV = '[data-testid="zone-navigator"]';
const GAUGE = '[data-testid="band-gauge"]';
const N = 6;

const up = (page: Page) => page.getByRole("button", { name: NEW_YEAR_E2E_NAV_UP });
const down = (page: Page) => page.getByRole("button", { name: NEW_YEAR_E2E_NAV_DOWN });
const expectZone = (page: Page, zone: number, timeout?: number) =>
  expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(zone), { timeout });
async function cameraY(page: Page): Promise<number> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!.y;
}

test.describe("reduced motion (instant cut)", () => {
  test.use({ reducedMotion: "reduce" });

  test("NN1 up and down move the zone, the nav, the gauge and the camera", async ({ page }) => {
    await openNewYearSky(page, { zoneCount: N, tier: "LOW" });
    const nav = page.locator(NAV);
    await expect(nav).toHaveAttribute("data-nav-variant", "vertical");
    await expect(nav).toHaveAttribute("data-zone-id", String(N));
    await expect(down(page)).toBeDisabled();
    await expect(up(page)).toBeEnabled();
    const before = await cameraY(page);
    await up(page).click();
    await expectZone(page, N - 1);
    await expect(nav).toHaveAttribute("data-zone-id", String(N - 1));
    await expect(page.locator(GAUGE)).toHaveAttribute("data-band", String(N - 1));
    await expect(down(page)).toBeEnabled();
    await expect.poll(() => cameraY(page)).toBeGreaterThan(before);
    await down(page).click();
    await expectZone(page, N);
  });

  test("NN2 up to the oldest zone: up disabled, thumb at the top", async ({ page }) => {
    await openNewYearSky(page, { zoneCount: N, tier: "LOW" });
    for (let zone = N - 1; zone >= 1; zone--) {
      await up(page).click();
      await expectZone(page, zone);
    }
    await expect(up(page)).toBeDisabled();
    await expect(down(page)).toBeEnabled();
    await expect(page.getByTestId("band-gauge-thumb")).toHaveAttribute("style", /top:\s*0%/);
  });

  test("NN3 one zone: the navigator is hidden", async ({ page }) => {
    await openNewYearSky(page, { zoneCount: 1, tier: "LOW" });
    await expect(page.locator(NAV)).toBeHidden();
    await expect(up(page)).toHaveCount(0);
    await expect(down(page)).toHaveCount(0);
    await expect(page.locator(GAUGE)).toHaveCount(0);
  });

  test("NN4 own stars are marked from the local vault, no ids in the DOM", async ({ page }) => {
    await seedNewYearOwnStars(page, [
      { zoneId: 2, slot: 0 },
      { zoneId: 4, slot: 0 },
    ]);
    await openNewYearStarSky(page, { tier: "LOW", fullZoneIds: E2E_NEW_YEAR_ALL_ZONES });
    const gauge = page.locator(GAUGE);
    await expect(gauge).toHaveAttribute("data-owned-bands", "2,4");
    await expect(gauge).toHaveAttribute("data-band", String(N));
    await expect(page.getByTestId("band-gauge-mark")).toHaveCount(2);
    const html = await gauge.evaluate((el) => el.outerHTML);
    for (const zone of [2, 4]) expect(html).not.toContain(newYearE2eItemId(zone, 0));
  });

  for (const size of [
    { name: "phone", width: 390, height: 844 },
    { name: "desktop", width: 1440, height: 900 },
  ]) {
    test(`NN5 touch targets and no clipping at ${size.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openNewYearSky(page, { zoneCount: N, tier: "LOW" });
      const boxes = [];
      for (const button of [up(page), down(page)]) {
        const box = await button.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(NEW_YEAR_E2E_NAV_MIN_TARGET_PX);
        expect(box!.height).toBeGreaterThanOrEqual(NEW_YEAR_E2E_NAV_MIN_TARGET_PX);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
        expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
        boxes.push(box!);
      }
      // MFW-174: the festival chip ends before the navigator, which keeps its gauge here.
      const card = await page.locator('[data-overlay-slot="top"]').boundingBox();
      const chip = await page.getByTestId("preview-event-chooser").locator("summary").boundingBox();
      expect(chip!.x + chip!.width).toBeLessThanOrEqual(card!.x);
      await expect(page.locator(GAUGE)).toHaveAttribute("role", "meter");
      const slot = await page.locator('[data-overlay-slot="top"]').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
      expect(slot.scroll).toBeLessThanOrEqual(slot.client);
      const gauge = await page.locator(GAUGE).boundingBox();
      expect(gauge).not.toBeNull();
      expect(gauge!.height).toBeGreaterThan(0);
      for (const b of boxes) expect(gauge!.y + gauge!.height <= b.y || b.y + b.height <= gauge!.y).toBe(true);
      const path = testInfo.outputPath(`navigator-${size.name}.png`);
      await page.screenshot({ path });
      await testInfo.attach(`navigator-${size.name}`, { path, contentType: "image/png" });
    });
  }
});

test("NN6 default motion: one up click flies to the next zone", async ({ page }) => {
  await openNewYearSky(page, { zoneCount: N, tier: "LOW" });
  await up(page).click();
  await expectZone(page, N - 1, 20_000);
});
