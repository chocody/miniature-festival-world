import { expect, test, type Page } from "@playwright/test";
import { NEW_YEAR_E2E_NAV_DOWN, NEW_YEAR_E2E_NAV_UP } from "./fixtures/newYearFindMyFixtures";
import { projectToClient } from "./helpers/cameraProbe";
import { openNewYearShowAt, shootNewYear } from "./helpers/newYearShow";
import { seedNewYearOwnStars } from "./helpers/newYearFindMy";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { waitForCameraRest } from "./helpers/sceneProbe";

/**
 * MFW-179 (backlog 17.39): the countdown digits are part of the sky. A drag moves them as far as a fixed point of the sky, they leave the
 * screen higher up and are back in their place in the plaza view; the final minute appears where the visitor is. Runs in the `new-year`
 * Playwright project; the screenshots are for the owner's review.
 */
const SCENE = "[data-new-year-scene]";
const HUD = '[data-testid="new-year-countdown"]';
const ZONE_COUNT = 6;
const BEFORE_AT = "2026-12-29T09:47:00.000Z";
const LAST_MINUTES_AT = "2026-12-31T16:57:30.000Z";
const FINAL_MINUTE_AT = "2026-12-31T16:59:01.000Z";
/** Any point will do: the camera is orthographic, so the whole sky moves by the same number of px. */
const SKY_POINT = { x: 0, y: 6, z: 0 };
const TOLERANCE_PX = 0.5;
/** Longer than the drag's velocity window: the sky stops where the finger does. */
const HOLD_MS = 150;

/** A drag from the middle of the sky that rests before it lets go, so nothing coasts. */
async function dragSky(page: Page, dx: number, dy: number): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 + dx, height / 2 + dy, { steps: 8 });
  await page.waitForTimeout(HOLD_MS);
  await page.mouse.move(width / 2 + dx, height / 2 + dy + 1);
  await page.mouse.up();
}

/** Where the digits and the sky point are on the screen, once the camera is at rest. */
async function read(page: Page) {
  await waitForCameraRest(page);
  const box = (await page.locator(`${HUD} [data-countdown-part]`).boundingBox())!;
  const sky = (await projectToClient(page, SKY_POINT))!;
  return { x: box.x, y: box.y, bottom: box.y + box.height, sky };
}
type Reading = Awaited<ReturnType<typeof read>>;
function expectMovedWithSky(from: Reading, to: Reading): void {
  expect(Math.abs(to.x - from.x - (to.sky.x - from.sky.x))).toBeLessThanOrEqual(TOLERANCE_PX);
  expect(Math.abs(to.y - from.y - (to.sky.y - from.sky.y))).toBeLessThanOrEqual(TOLERANCE_PX);
}
/** Presses the navigator until `zone` is reached (a drag may already have coasted into the next zone). */
async function goTo(page: Page, zone: number): Promise<void> {
  const scene = page.locator(SCENE);
  const current = async () => Number(await scene.getAttribute("data-sky-current-zone"));
  for (let at = await current(); at !== zone; at = await current()) {
    await page.getByRole("button", { name: at > zone ? NEW_YEAR_E2E_NAV_UP : NEW_YEAR_E2E_NAV_DOWN }).click();
    await expect(scene).not.toHaveAttribute("data-sky-current-zone", String(at));
  }
}

test.describe.configure({ timeout: 120_000 });

for (const view of [
  { label: "phone", size: { width: 390, height: 844 }, tier: "LOW", slotBehindDigits: 6 },
  { label: "desktop", size: { width: 1440, height: 900 }, tier: "MEDIUM", slotBehindDigits: 8 },
] as const) {
  // slotBehindDigits: a star slot of the newest zone that is behind the digits in the plaza view.
  test.describe(`${view.label} ${view.size.width}x${view.size.height}`, () => {
    test.use({ viewport: view.size });

    test(`CDS1 ${view.label}: the digits move with the sky, leave the screen higher up and come back to their place`, async ({ page }, testInfo) => {
      await openNewYearShowAt(page, BEFORE_AT, { zoneCount: ZONE_COUNT, tier: view.tier });
      const start = await read(page);
      await shootNewYear(page, testInfo, `countdown-sky-0-home-${view.label}.png`);

      await dragSky(page, 90, 160);
      const dragged = await read(page);
      expect(dragged.sky.x - start.sky.x).toBeGreaterThan(50);
      expect(dragged.sky.y - start.sky.y).toBeGreaterThan(100);
      expectMovedWithSky(start, dragged);
      await shootNewYear(page, testInfo, `countdown-sky-1-dragged-${view.label}.png`);

      await goTo(page, 4);
      const up = await read(page);
      expectMovedWithSky(start, up);
      expect(up.y).toBeGreaterThan(view.size.height);
      await expect(page.locator(HUD).getByRole("status")).not.toBeEmpty();
      await shootNewYear(page, testInfo, `countdown-sky-2-higher-${view.label}.png`);

      await goTo(page, ZONE_COUNT);
      const back = await read(page);
      expectMovedWithSky(start, back);
      expect(Math.abs(back.y - start.y)).toBeLessThanOrEqual(TOLERANCE_PX);
    });

    test(`CDS2 ${view.label}: the final minute appears where the visitor is, and moves with the sky from there`, async ({ page }, testInfo) => {
      await openNewYearShowAt(page, LAST_MINUTES_AT, { zoneCount: ZONE_COUNT, tier: view.tier });
      await goTo(page, 4);
      expect((await read(page)).y).toBeGreaterThan(view.size.height);
      await page.clock.fastForward(Date.parse(FINAL_MINUTE_AT) - (await page.evaluate(() => Date.now())));
      await expect(page.locator(HUD)).toHaveAttribute("data-countdown-view", "numerals");
      const shown = await read(page);
      expect(shown.y).toBeGreaterThan(0);
      expect(shown.bottom).toBeLessThan(view.size.height);
      await shootNewYear(page, testInfo, `countdown-sky-3-final-${view.label}.png`);
      await dragSky(page, 0, 120);
      const dragged = await read(page);
      expect(dragged.y).toBeGreaterThan(shown.y + 60);
      expectMovedWithSky(shown, dragged);
    });

    test(`CDS3 ${view.label}: Find My on a star behind the digits: they are dimmed while it is zoomed in, and back after a drag`, async ({
      page,
    }, testInfo) => {
      await seedNewYearOwnStars(page, [{ zoneId: ZONE_COUNT, slot: view.slotBehindDigits }]);
      await openNewYearShowAt(page, BEFORE_AT, { zoneCount: ZONE_COUNT, tier: view.tier });
      const layer = page.getByTestId("new-year-countdown-sky");
      await expect(layer).toHaveCSS("opacity", "1");
      await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
      await expect(page.locator(SCENE)).toHaveAttribute("data-sky-zoom", "in");
      await waitForCameraRest(page);
      await expect(layer).toHaveCSS("opacity", "0.6");
      await shootNewYear(page, testInfo, `countdown-sky-4-find-my-${view.label}.png`);
      await dragSky(page, 0, 40);
      await expect(layer).toHaveCSS("opacity", "1");
    });
  });
}
