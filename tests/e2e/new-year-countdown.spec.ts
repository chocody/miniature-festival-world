import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { NEW_YEAR_E2E_TIME_PATH } from "./fixtures/newYearFixtures";
import { openNewYearPlaza } from "./helpers/newYearScene";

/**
 * MFW-147 (backlog 17.22): the New Year countdown in the sky. Playwright's clock drives the page; GET /api/time is mocked and
 * answers with the page's own (fake) clock, so the server offset is ~0 and the countdown follows the fake time. Runs in the
 * `new-year` Playwright project.
 */
const HUD = '[data-testid="new-year-countdown"]';
const PHONE = { width: 360, height: 640 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;

/** 2 days 07:00:00 before Thai midnight. */
const BEFORE_AT = "2026-12-29T10:00:00.000Z";
/** 23:59:20 Thai time: room for the page to load before the clock is pinned at 23:59:50.5. */
const LOAD_AT = "2026-12-31T16:59:20.000Z";
const PIN_AT = "2026-12-31T16:59:50.500Z";

async function routeTimeToPageClock(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_TIME_PATH,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const now = await page.evaluate(() => new Date().toISOString());
      return route.fulfill({ status: 200, headers: { "cache-control": "no-store" }, json: { now } });
    },
  );
}

async function openAt(page: Page, time: string): Promise<void> {
  await page.clock.install({ time: new Date(time) });
  await routeTimeToPageClock(page);
  await openNewYearPlaza(page, { zoneCount: 1, tier: "LOW" });
  await expect(page.getByTestId("loading-screen")).toHaveCount(0, { timeout: 25_000 });
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-synced", "true");
}

async function shoot(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The drawn countdown never overlaps a HUD control (corner column, zone navigator) or the landing panel. */
async function expectClearOfHud(page: Page): Promise<void> {
  const drawn = await page.locator(`${HUD} [data-countdown-part]`).boundingBox();
  expect(drawn).not.toBeNull();
  const others = page.locator(
    '[data-overlay-slot="corner"] > *, [data-overlay-slot="top"] nav:not([hidden]) > *, [data-overlay-slot="panel"]',
  );
  for (let i = 0; i < (await others.count()); i++) {
    const box = await others.nth(i).boundingBox();
    if (box === null) continue;
    expect(overlaps(drawn!, box), `countdown ${JSON.stringify(drawn)} vs HUD ${JSON.stringify(box)}`).toBe(false);
  }
}

test.describe.configure({ timeout: 90_000 });

for (const [label, viewport] of [
  ["phone", PHONE],
  ["desktop", DESKTOP],
] as const) {
  test.describe(`${label} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test(`CDE1 ${label}: before the last minute the sky shows the days, the clock and Thai time, clear of the HUD`, async ({ page }, testInfo) => {
      await openAt(page, BEFORE_AT);
      const hud = page.locator(HUD);
      await expect(hud).toHaveAttribute("data-countdown-view", "chip");
      const chip = hud.locator('[data-countdown-part="chip"]');
      await expect(chip).toBeVisible();
      await expect(chip).toContainText("อีก 2 วัน");
      await expect(chip).toContainText(/07:00:00|06:59:5\d/);
      await expect(chip).toContainText("สู่ปี 2027");
      await expect(chip).toContainText("เวลาประเทศไทย");
      await expect(hud.getByRole("status")).toHaveText(/^อีก 2 วัน 07:00 สู่ปี 2027$/);
      await expectClearOfHud(page);
      await shoot(page, testInfo, `countdown-before-${label}.png`);
    });

    test(`CDE2 ${label}: from 23:59:50 the numerals count 10 … 1, then the greeting banner`, async ({ page }, testInfo) => {
      await openAt(page, LOAD_AT);
      await page.clock.pauseAt(new Date(PIN_AT));
      const hud = page.locator(HUD);
      const numerals = hud.locator('[data-countdown-part="numerals"] [data-countdown-pulse]');
      await expect(hud).toHaveAttribute("data-countdown-view", "numerals");
      for (let n = 10; n >= 1; n--) {
        await expect(numerals).toHaveText(String(n));
        if (n === 10) {
          await expectClearOfHud(page);
          await shoot(page, testInfo, `countdown-final-minute-${label}.png`);
        }
        await page.clock.runFor(1000);
      }
      await expect(hud).toHaveAttribute("data-countdown-view", "banner");
      await expect(hud.locator('[data-countdown-part="banner"]')).toHaveText("สวัสดีปีใหม่ 2027");
      await expect(hud.getByRole("status")).toHaveText("สวัสดีปีใหม่ 2027");
      await page.clock.resume();
      await expectClearOfHud(page);
      await shoot(page, testInfo, `countdown-banner-${label}.png`);
    });
  });
}
