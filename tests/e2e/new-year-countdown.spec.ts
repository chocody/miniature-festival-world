import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_NEW_YEAR_START_CREATE_LABEL } from "./fixtures/newYearCustomizerFixtures";
import { NEW_YEAR_E2E_TIME_PATH } from "./fixtures/newYearFixtures";
import { E2E_NEW_YEAR_NEXT, E2E_NEW_YEAR_WISH_TEXT_LABEL } from "./fixtures/newYearSendFixtures";
import { CLEAN_WISH } from "./fixtures/wishCopy";
import { openNewYearPlaza } from "./helpers/newYearScene";
import { waitForSendGhost } from "./helpers/newYearSend";

/**
 * MFW-147 (backlog 17.22), MFW-171 (17.34): the New Year countdown in the sky, drawn as constellation digits. Playwright's clock drives the page; GET /api/time is mocked and
 * answers with the page's own (fake) clock, so the server offset is ~0 and the countdown follows the fake time. Runs in the
 * `new-year` Playwright project.
 */
const HUD = '[data-testid="new-year-countdown"]';
const PHONE = { width: 360, height: 640 } as const;
const LARGE_PHONE = { width: 390, height: 844 } as const;
const TABLET = { width: 800, height: 1000 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
/** The 2027 sign starts below this fraction of the screen height at every tested size (measured on the plaza view). */
const SIGN_TOP_FRACTION = 0.645;

/** 2 days 07:13:00 before Thai midnight: a minute of room before the minutes change. */
const BEFORE_AT = "2026-12-29T09:47:00.000Z";
/** 224 hours before it (an early preview): three-digit hours. */
const EARLY_AT = "2026-12-22T09:00:00.000Z";
/** 23:59:20 Thai time: room for the page to load before the clock is pinned at 23:59:50.1. */
const LOAD_AT = "2026-12-31T16:59:20.000Z";
const PIN_AT = "2026-12-31T16:59:50.100Z";
/** From the pin to a moment when every digit has finished its glide (tick + glideMs after the second). */
const SETTLE_MS = 500;
/** Longer than glideMs, shorter than the time left in the second after SETTLE_MS. */
const GLIDE_ROOM_MS = 550;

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

async function openAt(page: Page, time: string, zoneCount = 1): Promise<void> {
  await page.clock.install({ time: new Date(time) });
  await routeTimeToPageClock(page);
  await openNewYearPlaza(page, { zoneCount, tier: "LOW" });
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

/** The drawn countdown stays on the screen and never overlaps a HUD control (corner column, zone navigator) or a panel. */
async function expectClearOfHud(page: Page): Promise<Box> {
  const drawn = await page.locator(`${HUD} [data-countdown-part]`).boundingBox();
  expect(drawn).not.toBeNull();
  const { width, height } = page.viewportSize()!;
  expect(drawn!.x).toBeGreaterThanOrEqual(0);
  expect(drawn!.y).toBeGreaterThanOrEqual(0);
  expect(drawn!.x + drawn!.width).toBeLessThanOrEqual(width);
  expect(drawn!.y + drawn!.height).toBeLessThanOrEqual(height);
  const others = page.locator(
    '[data-overlay-slot="corner"] > *, [data-overlay-slot="corner"] summary, [data-overlay-slot="top"]:has(nav:not([hidden])), [data-overlay-slot="panel"], [data-testid="customizer-panel"]',
  );
  for (let i = 0; i < (await others.count()); i++) {
    const box = await others.nth(i).boundingBox();
    if (box === null) continue;
    expect(overlaps(drawn!, box), `countdown ${JSON.stringify(drawn)} vs HUD ${JSON.stringify(box)}`).toBe(false);
  }
  return drawn!;
}

/** CSS transitions run on real time, not on Playwright's clock: jump to their end. */
async function finishTransitions(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
  });
}

/** Holds the midnight burst (a CSS animation, so Playwright's clock does not drive it) at `ms` for the screenshot. */
async function freezeBurst(page: Page, ms: number): Promise<void> {
  await page.evaluate((at) => {
    for (const a of document.getAnimations()) {
      if ((a as CSSAnimation).animationName !== "countdown-burst") continue;
      a.pause();
      a.currentTime = at;
    }
  }, ms);
}

test.describe.configure({ timeout: 90_000 });

for (const [label, viewport] of [
  ["phone", PHONE],
  ["large-phone", LARGE_PHONE],
  ["tablet", TABLET],
  ["desktop", DESKTOP],
] as const) {
  test.describe(`${label} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test(`CDE1 ${label}: before the last minute the sky shows hours, minutes and seconds, clear of the HUD`, async ({ page }, testInfo) => {
      await openAt(page, BEFORE_AT);
      const hud = page.locator(HUD);
      await expect(hud).toHaveAttribute("data-countdown-view", "chip");
      const chip = hud.locator('[data-countdown-part="chip"]');
      await expect(chip).toBeVisible();
      await expect(chip).toHaveText(/^ชั่วโมง\s*นาที\s*วินาที$/);
      await expect(chip).toHaveAttribute("data-countdown-hours", "55");
      const group = (unit: string) => chip.locator(`[data-countdown-unit="${unit}"]`);
      await expect(group("hours")).toHaveAttribute("data-countdown-value", "55");
      await expect(group("minutes")).toHaveAttribute("data-countdown-value", "12");
      await expect(chip.locator("[data-countdown-digit]")).toHaveCount(6);
      await expect(hud.getByRole("status")).toHaveText(/^อีก 2 วัน 07:13 สู่ปี 2027$/);

      const drawn = await expectClearOfHud(page);
      expect(drawn.y + drawn.height).toBeLessThan(viewport.height * SIGN_TOP_FRACTION);
      expect(Math.abs(drawn.x + drawn.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
      const hours = (await group("hours").boundingBox())!;
      const minutes = (await group("minutes").boundingBox())!;
      const seconds = (await group("seconds").boundingBox())!;
      expect(seconds.x).toBeGreaterThan(minutes.x + minutes.width);
      expect(minutes.y).toBe(hours.y);
      expect(minutes.x).toBeGreaterThan(hours.x + hours.width);
      // MFW-180: a faint part of the sky.
      expect(Number(await chip.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(0.6);
      await shoot(page, testInfo, `countdown-before-${label}.png`);
    });

    test(`CDE2 ${label}: from 23:59:50 the gold number counts 10 … 1, then one burst and the greeting banner`, async ({ page }, testInfo) => {
      await openAt(page, LOAD_AT);
      await page.clock.pauseAt(new Date(PIN_AT));
      const hud = page.locator(HUD);
      const numerals = hud.locator('[data-countdown-part="numerals"]');
      await expect(hud).toHaveAttribute("data-countdown-view", "numerals");
      await page.clock.runFor(SETTLE_MS);
      for (let n = 10; n >= 1; n--) {
        await expect(numerals).toHaveAttribute("data-countdown-value", String(n));
        await expect(numerals.locator("[data-countdown-digit]").last()).toHaveAttribute("data-countdown-digit", String(n % 10));
        if (n === 10 || n === 7) {
          await expect(numerals).toHaveText("เวลาประเทศไทย");
          await expectClearOfHud(page);
          await finishTransitions(page);
          await shoot(page, testInfo, `countdown-final-minute-${n}-${label}.png`);
        }
        // Past the second first, so React has drawn the new number; then through its glide.
        await page.clock.runFor(1000 - GLIDE_ROOM_MS);
        if (n > 1) await expect(numerals).toHaveAttribute("data-countdown-value", String(n - 1));
        await page.clock.runFor(GLIDE_ROOM_MS);
      }
      await expect(hud).toHaveAttribute("data-countdown-view", "banner");
      await expect(hud.locator('[data-countdown-part="banner"]')).toHaveText("สวัสดีปีใหม่ 2027");
      await expect(hud.getByRole("status")).toHaveText("สวัสดีปีใหม่ 2027");
      await expect(hud.locator("[data-countdown-burst]")).toHaveCount(1);
      await freezeBurst(page, 450);
      await shoot(page, testInfo, `countdown-midnight-${label}.png`);
      await page.clock.runFor(2000);
      await expect(hud.locator("[data-countdown-burst]")).toHaveCount(0);
      await page.clock.resume();
      await expectClearOfHud(page);
      await shoot(page, testInfo, `countdown-banner-${label}.png`);
    });

    test(`CDE3 ${label}: clear of the zone navigator with three-digit hours, and of the panels while customizing and sending`, async ({
      page,
    }, testInfo) => {
      await openAt(page, EARLY_AT, 6);
      await expect(page.locator('[data-overlay-slot="top"] nav')).toBeVisible();
      const chip = page.locator(`${HUD} [data-countdown-part="chip"]`);
      await expect(chip).toHaveAttribute("data-countdown-hours", /^2\d\d$/);
      const drawn = await expectClearOfHud(page);
      expect(drawn.y + drawn.height).toBeLessThan(viewport.height * SIGN_TOP_FRACTION);
      // MFW-180: centred over the village, also beside the navigator.
      expect(Math.abs(drawn.x + drawn.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
      await shoot(page, testInfo, `countdown-three-digits-${label}.png`);

      const root = page.locator("[data-flow-state]");
      await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL, exact: true }).click();
      await expect(root).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
      await expectClearOfHud(page);
      await shoot(page, testInfo, `countdown-customize-${label}.png`);
      await page.getByRole("button", { name: E2E_NEW_YEAR_NEXT }).click();
      await expect(chip).toBeHidden(); // the wish dialog replaces the sky
      await page.getByRole("textbox", { name: E2E_NEW_YEAR_WISH_TEXT_LABEL }).fill(CLEAN_WISH);
      await page.getByRole("button", { name: E2E_NEW_YEAR_NEXT }).click();
      await expect(root).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
      await waitForSendGhost(page, 6); // the sky is drawn again
      await expect(chip).toBeVisible();
      await expectClearOfHud(page);
      await shoot(page, testInfo, `countdown-send-${label}.png`);
    });
  });
}
