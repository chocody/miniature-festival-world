import { expect, test, type Page } from "@playwright/test";
import { E2E_NEW_YEAR_START_CREATE_LABEL } from "./fixtures/newYearCustomizerFixtures";
import { NEW_YEAR_E2E_TIME_PATH } from "./fixtures/newYearFixtures";
import { E2E_NEW_YEAR_REPLAY } from "./fixtures/newYearReplayFixtures";
import { locateNewYearFxTargets } from "./helpers/newYearPlazaFx";
import { openNewYearShowAt, passTime, readFireworks, shootNewYear } from "./helpers/newYearShow";

/**
 * MFW-177 (backlog 17.37): the midnight show again, from the page's own clock. Runs in the `new-year` Playwright project; the screenshots
 * are for the owner's review.
 */
const SCENE = "[data-new-year-scene]";
const HUD = '[data-testid="new-year-countdown"]';
const BUTTON = '[data-testid="show-replay"]';
const PHONE = { width: 390, height: 844 } as const;
/** 1 Jan, 00:20 Thai time: the real greeting is over. */
const AFTER_AT = "2026-12-31T17:20:00.000Z";
const PIN_MS = Date.parse("2026-12-31T17:21:00.000Z");
const { leadMs, showMs, greetingTailMs } = E2E_NEW_YEAR_REPLAY;
const MIN_TOUCH_PX = 44;
/** The sign's light has faded and the last frame is drawn. */
const SETTLE_MS = 3_000;

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The button is on the screen, easy to touch, and clear of the digits or the greeting, the HUD controls and the panel. */
async function expectButtonClear(page: Page): Promise<void> {
  const box = (await page.locator(BUTTON).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.height).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  expect(box.width).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  const others = page.locator(
    `${HUD} [data-countdown-part], [data-overlay-slot="corner"] > *, [data-overlay-slot="corner"] summary, [data-overlay-slot="top"]:has(nav:not([hidden])), [data-overlay-slot="panel"]`,
  );
  for (let i = 0; i < (await others.count()); i++) {
    const other = await others.nth(i).boundingBox();
    if (other !== null) expect(overlaps(box, other), `button ${JSON.stringify(box)} vs ${JSON.stringify(other)}`).toBe(false);
  }
}

/** Playwright's clock stands still from here on, so every step of the replay is exact. */
async function pin(page: Page): Promise<void> {
  await page.clock.pauseAt(new Date(PIN_MS));
}

/** React draws a new phase in real time: wait for it, then let the frames that follow it run. */
async function runTo(page: Page, ms: number, phase: string): Promise<void> {
  await passTime(page, ms);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", phase);
}

/** The frames the scene draws in SETTLE_MS: none on LOW; HIGH keeps its own slow ambient motion. */
async function idleFrames(page: Page): Promise<number> {
  const { frame } = await readFireworks(page);
  await page.clock.runFor(SETTLE_MS);
  return (await readFireworks(page)).frame - frame;
}

/** Nothing of the replay is left: no digits, light or fireworks, and the scene draws only what it drew before the replay (`idle`). */
async function expectNothingLeft(page: Page, idle: number): Promise<void> {
  const scene = page.locator(SCENE);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "after");
  await expect(page.locator(`${HUD} [data-countdown-part]`)).toHaveCount(0);
  await expect(scene).toHaveAttribute("data-firework-show", "off");
  await expect(scene).toHaveAttribute("data-sign-lit", "false");
  await page.clock.runFor(SETTLE_MS);
  expect((await readFireworks(page)).dots).toBe(0);
  expect(Math.abs((await idleFrames(page)) - idle)).toBeLessThanOrEqual(1);
}

test.describe.configure({ timeout: 120_000 });

for (const view of [
  { label: "small-phone", size: { width: 360, height: 640 }, zoneCount: 6 },
  { label: "phone", size: PHONE, zoneCount: 1 },
  { label: "desktop", size: { width: 1440, height: 900 }, zoneCount: 6 },
] as const) {
  test(`NYREP1 ${view.label}: the whole show plays again and ends by itself where the visitor was (screenshots)`, async ({ page }, testInfo) => {
    await page.setViewportSize(view.size);
    let syncs = 0;
    page.on("request", (r) => (syncs += new URL(r.url()).pathname === NEW_YEAR_E2E_TIME_PATH ? 1 : 0));
    await openNewYearShowAt(page, AFTER_AT, { zoneCount: view.zoneCount, tier: "LOW" });
    const scene = page.locator(SCENE);
    const button = page.locator(BUTTON);
    if (view.zoneCount > 1) {
      await page.locator('[data-testid="zone-navigator"]').getByRole("button").first().click();
      await expect(scene).toHaveAttribute("data-sky-current-zone", String(view.zoneCount - 1));
    }
    await pin(page);
    const zone = await scene.getAttribute("data-sky-current-zone");
    const syncsBefore = syncs;
    await page.clock.runFor(SETTLE_MS);
    const idle = await idleFrames(page);
    expect(idle).toBe(0);
    await expect(button).toHaveText(E2E_NEW_YEAR_REPLAY.start);
    await expectButtonClear(page);
    await shootNewYear(page, testInfo, `replay-0-button-${view.label}.png`);

    await button.click();
    await expect(button).toHaveText(E2E_NEW_YEAR_REPLAY.stop);
    await expect(page.locator(`${HUD} [data-countdown-part="numerals"]`)).toHaveAttribute("data-countdown-value", "10");
    await expect(scene).toHaveAttribute("data-firework-show", "off");
    await expectButtonClear(page);
    await shootNewYear(page, testInfo, `replay-1-digits-${view.label}.png`);

    await runTo(page, leadMs + 100, "show");
    await expect(scene).toHaveAttribute("data-firework-show", "on");
    await expect(scene).toHaveAttribute("data-sign-lit", "true");
    await page.clock.runFor(E2E_NEW_YEAR_REPLAY.openBurstMs);
    expect((await readFireworks(page)).dots).toBeGreaterThan(0);
    await expectButtonClear(page);
    await shootNewYear(page, testInfo, `replay-2-show-${view.label}.png`);

    await runTo(page, showMs - E2E_NEW_YEAR_REPLAY.openBurstMs, "greeting");
    await expect(scene).toHaveAttribute("data-firework-show", "off");
    await expect(scene).toHaveAttribute("data-sign-lit", "true");
    await runTo(page, greetingTailMs, "after");
    await expect(button).toHaveText(E2E_NEW_YEAR_REPLAY.start);
    await expectNothingLeft(page, idle);
    await expect(scene).toHaveAttribute("data-sky-current-zone", zone!);
    expect(syncs).toBe(syncsBefore);
  });
}

test("NYREP2 HIGH: stopping in the middle clears the sky at once, and the launchpads work again (screenshots)", async ({ page }, testInfo) => {
  await page.setViewportSize(PHONE);
  await openNewYearShowAt(page, AFTER_AT, { zoneCount: 1, tier: "HIGH" });
  const pad = (await locateNewYearFxTargets(page)).pads[1]!;
  await pin(page);
  const scene = page.locator(SCENE);
  const idle = await idleFrames(page);
  await page.locator(BUTTON).click();
  await runTo(page, leadMs + 100, "show");
  await expect(scene).toHaveAttribute("data-firework-show", "on");
  await passTime(page, 8_000);
  await expect.poll(async () => (await readFireworks(page)).dots).toBeGreaterThan(0);
  await page.mouse.click(pad.x, pad.y);
  await page.clock.runFor(100);
  await expect(scene).not.toHaveAttribute("data-new-year-fx-count"); // the pads rest, as in the real show
  await shootNewYear(page, testInfo, "replay-3-before-stop-phone.png");
  await page.locator(BUTTON).click();
  await expectNothingLeft(page, idle);
  await shootNewYear(page, testInfo, "replay-4-stopped-phone.png");
  await page.mouse.click(pad.x, pad.y);
  await page.clock.runFor(100);
  await expect(scene).toHaveAttribute("data-new-year-fx", "firework");
});

test("NYREP3 starting to customize stops the replay and hides the button; coming back does not resume it", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openNewYearShowAt(page, AFTER_AT, { zoneCount: 1, tier: "LOW" });
  await pin(page);
  await page.locator(BUTTON).click();
  await runTo(page, leadMs + 100, "show");
  await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL }).click();
  await expect(page.getByTestId("customizer-panel")).toBeVisible();
  await expect(page.locator(BUTTON)).toHaveCount(0);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "after");
  await expect(page.locator(SCENE)).toHaveAttribute("data-firework-show", "off");
  await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "false");
  await page.clock.runFor(1_000);
  expect((await readFireworks(page)).dots).toBe(0);
  await page.getByTestId("customizer-panel").getByRole("button", { name: E2E_NEW_YEAR_REPLAY.cancelCreate, exact: true }).click();
  await expect(page.locator(BUTTON)).toHaveText(E2E_NEW_YEAR_REPLAY.start);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "after");
});

test("NYREP4 reduced motion: the still show, no launch (screenshot)", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(PHONE);
  await openNewYearShowAt(page, AFTER_AT, { zoneCount: 1, tier: "HIGH" });
  await pin(page);
  const idle = await idleFrames(page);
  await page.locator(BUTTON).click();
  await expect(page.locator(`${HUD} [data-countdown-part="numerals"]`)).toHaveAttribute("data-countdown-pulse", "off");
  await runTo(page, leadMs + 100, "show");
  await expect(page.locator(SCENE)).toHaveAttribute("data-firework-show", "still");
  await expect(page.locator(`${HUD} [data-countdown-burst]`)).toHaveCount(0);
  await page.clock.runFor(1_000);
  const before = await readFireworks(page);
  expect(before.dots).toBeGreaterThan(0);
  await page.clock.runFor(3_000);
  expect(await readFireworks(page)).toEqual(before);
  await expect(page.locator(SCENE)).not.toHaveAttribute("data-firework-show-launches");
  await shootNewYear(page, testInfo, "replay-5-reduced-phone.png");
  await page.locator(BUTTON).click();
  await expectNothingLeft(page, idle);
});

for (const [width, height] of [[844, 390], [667, 375], [800, 1000]] as const) {
  test(`NYREP5 ${width}x${height}: the button stays clear of the digits, the greeting and the HUD`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await openNewYearShowAt(page, AFTER_AT, { zoneCount: 6, tier: "LOW" });
    await pin(page);
    await expectButtonClear(page);
    await page.locator(BUTTON).click();
    await expectButtonClear(page);
    await shootNewYear(page, testInfo, `replay-6-digits-${width}x${height}.png`);
    await runTo(page, leadMs + 100, "show");
    await expectButtonClear(page);
    await shootNewYear(page, testInfo, `replay-6-greeting-${width}x${height}.png`);
  });
}

test("NYREP6 360x640: the button makes room for a message in the zone navigator", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openNewYearShowAt(page, AFTER_AT, { zoneCount: 6, tier: "LOW" });
  await page.route((url) => url.pathname === "/api/creations", (route) => route.fulfill({ status: 500, json: {} }));
  // Two zones are loaded ahead: the third one up is the first to fail.
  const up = page.locator('[data-testid="zone-navigator"]').getByRole("button").first();
  for (const zone of ["5", "4", "3"]) {
    await up.click();
    await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", zone);
  }
  await expect(page.locator('[data-testid="zone-navigator"] p')).toBeVisible({ timeout: 20_000 });
  await expectButtonClear(page);
  await shootNewYear(page, testInfo, "replay-7-message-idle.png");
  await page.locator(BUTTON).click();
  await expectButtonClear(page);
  await shootNewYear(page, testInfo, "replay-7-message-playing.png");
});
