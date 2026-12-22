import { expect, test, type Page } from "@playwright/test";
import {
  E2E_SHOOTING_STAR_CROSS_MS,
  E2E_SHOOTING_STAR_EMPTY,
  E2E_SHOOTING_STAR_FIRST_MAX_MS,
  E2E_SHOOTING_STAR_GAP_MS,
  E2E_SHOOTING_STAR_MAX_LOADS,
  E2E_SHOOTING_STAR_REPORT_LABEL,
} from "./fixtures/newYearShootingStarFixtures";
import { readBubbleBox } from "./helpers/christmasOrnamentInspect";
import { readRenderedFrames } from "./helpers/christmasTreeLights";
import {
  AFTER_MIDNIGHT,
  FLIGHT_STEP_MS,
  isStarDrawn,
  openShootingStarSky,
  readCrossing,
  SKY_SCENE,
  starButton,
  starPhase,
  starWish,
  steerStarPick,
  STAR_WISH,
  STAR_WISH_ID,
  STAR_WISH_TEXT,
  waitForShootingStar,
} from "./helpers/newYearShootingStar";
import { shootNewYear } from "./helpers/newYearShow";
import { readStarPoints } from "./helpers/newYearStarInspect";
import { E2E_MIN_TOUCH_TARGET_PX } from "./helpers/sceneProbe";
import { E2E_BUBBLE_ALIGN_TOLERANCE_PX, E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/** MFW-176 (backlog 17.36): a shooting star crosses the New Year sky; a tap on it opens someone's public wish. */
const SMALL = { name: "360x640", width: 360, height: 640 } as const;
const PHONE = { name: "390x844", width: 390, height: 844 } as const;
const DESKTOP = { name: "1440x900", width: 1440, height: 900 } as const;
const TEST_TIMEOUT_MS = 180_000;
/** Far more steps than a flight takes. */
const MAX_STEPS = 120;
const MID_FLIGHT_STEP = 6;

const bubble = (page: Page) => page.getByTestId(E2E_WISH_BUBBLE_TESTID);
const scene = (page: Page) => page.locator(SKY_SCENE);

/** Steps the clock until the flight has ended; `each` runs after every step. */
async function flyToWish(page: Page, each: (step: number) => Promise<void> = async () => {}): Promise<number> {
  await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "flying");
  let steps = 0;
  while ((await starWish(page).getAttribute("data-shooting-star-phase")) === "flying") {
    expect(++steps).toBeLessThan(MAX_STEPS);
    await expect(bubble(page)).toHaveCount(0);
    await page.clock.runFor(FLIGHT_STEP_MS);
    await each(steps);
  }
  return steps;
}

async function expectBubbleOverWish(page: Page): Promise<void> {
  await page.clock.runFor(10 * FLIGHT_STEP_MS);
  await expect(bubble(page)).toBeVisible();
  await expect(bubble(page)).toContainText(STAR_WISH_TEXT);
  await expect(bubble(page).getByRole("button", { name: E2E_SHOOTING_STAR_REPORT_LABEL })).toBeVisible();
  const box = (await readBubbleBox(page))!;
  const at = (await readStarPoints(page)).find((p) => p.id === STAR_WISH_ID)!;
  expect(Math.abs(box.cx - at.x)).toBeLessThanOrEqual(E2E_BUBBLE_ALIGN_TOLERANCE_PX);
  expect(box.bottom).toBeLessThan(at.y);
  await expect(scene(page)).toHaveAttribute("data-sky-zoom", "in");
  await expect(scene(page)).toHaveAttribute("data-sky-current-zone", String(STAR_WISH.zone));
}

/** Everything over the sky; the digits too. */
const hudOver = (page: Page, points: readonly { x: number; y: number }[]) =>
  page.evaluate((list) => {
    const hud = '[data-testid="overlay-layer"] :is(button, summary, nav), [data-overlay-slot="panel"], [data-overlay-slot="top"], [data-countdown-part]';
    const rects = [...document.querySelectorAll(hud)].map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 1);
    return list.flatMap((p) => rects.filter(({ r }) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom).map(({ el }) => el.outerHTML.slice(0, 80)));
  }, points);

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const size of [SMALL, PHONE, DESKTOP]) {
    test(`NYSS1 ${size.name}: one crosses a free part of the sky; a tap flies to a wish and opens its bubble (screenshots)`, async ({ page }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      const requested = await openShootingStarSky(page, { size });
      expect(await isStarDrawn(page)).toBe(false);
      await waitForShootingStar(page, E2E_SHOOTING_STAR_FIRST_MAX_MS);
      await page.clock.runFor(E2E_SHOOTING_STAR_CROSS_MS / 3);
      expect(await isStarDrawn(page)).toBe(true);
      const { way, head } = await readCrossing(page);
      expect(await hudOver(page, way)).toEqual([]);
      await shootNewYear(page, testInfo, `${size.name}-1-crossing.png`);
      expect(requested).toEqual([]); // nothing is looked for before the tap
      await steerStarPick(page, "pointerup");
      await page.mouse.click(head.x + E2E_MIN_TOUCH_TARGET_PX / 2, head.y + E2E_MIN_TOUCH_TARGET_PX / 2);
      const steps = await flyToWish(page, async (step) => {
        if (step === 2) await shootNewYear(page, testInfo, `${size.name}-2-caught.png`);
        if (step === MID_FLIGHT_STEP) await shootNewYear(page, testInfo, `${size.name}-3-flight.png`);
      });
      expect(steps).toBeGreaterThan(MID_FLIGHT_STEP);
      await expectBubbleOverWish(page);
      expect(await starPhase(page)).toBe("idle");
      await shootNewYear(page, testInfo, `${size.name}-4-bubble.png`);
      expect(requested[0]).toBe(STAR_WISH.zone);
      // Closing it leaves the camera on the star, as Find My does.
      await page.mouse.click(size.width / 2, size.height * 0.75);
      await page.clock.runFor(1_000);
      await expect(scene(page)).toHaveAttribute("data-sky-current-zone", String(STAR_WISH.zone));
    });
  }

  test("NYSS2 a missed star does nothing, and the scene is still until the next one, a gap later", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const requested = await openShootingStarSky(page, { size: PHONE, time: AFTER_MIDNIGHT, tier: "LOW" });
    const idle = await readRenderedFrames(page);
    await waitForShootingStar(page, E2E_SHOOTING_STAR_FIRST_MAX_MS);
    expect(await readRenderedFrames(page)).toBeGreaterThan(idle);
    await page.clock.runFor(E2E_SHOOTING_STAR_CROSS_MS + 500);
    expect(await starPhase(page)).toBe("idle");
    expect(await isStarDrawn(page)).toBe(false);
    const drawn = await readRenderedFrames(page);
    await page.clock.runFor(10_000);
    expect(await readRenderedFrames(page)).toBe(drawn);
    expect(await waitForShootingStar(page, E2E_SHOOTING_STAR_GAP_MS.max)).toBeGreaterThan(E2E_SHOOTING_STAR_GAP_MS.min - 20_000);
    expect(requested).toEqual([]);
    await expect(bubble(page)).toHaveCount(0);
  });

  test("NYSS3 a drag that begins on it pans the sky and opens nothing; a drag on the way calls the flight off", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const requested = await openShootingStarSky(page, { size: PHONE, time: AFTER_MIDNIGHT });
    const drag = async (from: { x: number; y: number }) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x, from.y + 60, { steps: 6 });
      await page.mouse.up();
    };
    await waitForShootingStar(page, E2E_SHOOTING_STAR_FIRST_MAX_MS);
    await page.clock.runFor(600);
    await drag((await readCrossing(page)).head);
    await expect(scene(page)).toHaveAttribute("data-scene-input", "PAN_END");
    await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "idle");
    expect(requested).toEqual([]);

    await page.clock.runFor(E2E_SHOOTING_STAR_CROSS_MS);
    await waitForShootingStar(page, E2E_SHOOTING_STAR_GAP_MS.max);
    await page.clock.runFor(600);
    const { head } = await readCrossing(page);
    await steerStarPick(page, "pointerup");
    await page.mouse.click(head.x, head.y);
    await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "flying");
    for (let i = 0; i < MID_FLIGHT_STEP; i++) await page.clock.runFor(FLIGHT_STEP_MS);
    await drag({ x: PHONE.width / 2, y: PHONE.height / 2 });
    await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "idle");
    await page.clock.runFor(5_000);
    await expect(bubble(page)).toHaveCount(0);
    await expect(scene(page)).toHaveAttribute("data-sky-zoom", "out");
  });

  test("NYSS4 with nothing to open it was only decoration: a few requests, no word, and the tap reaches nothing behind it", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const requested = await openShootingStarSky(page, { size: PHONE, openIds: new Set() });
    await waitForShootingStar(page, E2E_SHOOTING_STAR_FIRST_MAX_MS);
    await page.clock.runFor(600);
    const { head } = await readCrossing(page);
    await page.mouse.click(head.x, head.y);
    await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "idle");
    await page.clock.runFor(1_000);
    expect(await starPhase(page)).toBe("idle");
    expect(requested).toHaveLength(E2E_SHOOTING_STAR_MAX_LOADS);
    await expect(page.getByText(E2E_SHOOTING_STAR_EMPTY)).toHaveCount(0);
    await expect(bubble(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("NYSS5 the keyboard has the same: the button shows when it gets the focus", async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openShootingStarSky(page, { size: PHONE });
    expect((await starWish(page).boundingBox())!.width).toBeLessThanOrEqual(1); // clipped
    for (let i = 0; i < 12 && !(await starButton(page).evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(starButton(page)).toBeFocused();
    expect((await starWish(page).boundingBox())!.width).toBeGreaterThanOrEqual(E2E_MIN_TOUCH_TARGET_PX);
    await shootNewYear(page, testInfo, "390x844-keyboard-button.png");
    await steerStarPick(page, "click");
    await page.keyboard.press("Enter");
    await flyToWish(page);
    await expectBubbleOverWish(page);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const size of [SMALL, PHONE, DESKTOP]) {
    test(`NYSS6 ${size.name}: no star crosses; a still button cuts to a wish (screenshots)`, async ({ page }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await openShootingStarSky(page, { size, time: AFTER_MIDNIGHT });
      await expect(page.getByTestId("show-replay")).toBeVisible();
      await shootNewYear(page, testInfo, `${size.name}-5-reduced-button.png`);
      const box = (await starButton(page).boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(E2E_MIN_TOUCH_TARGET_PX);
      const overlaps = await starButton(page).evaluate((el) => {
        const a = el.getBoundingClientRect();
        const others = document.querySelectorAll('[data-testid="overlay-layer"] :is(button, a, summary), [data-overlay-slot="panel"], [data-overlay-slot="top"]');
        return [...others]
          .filter((o) => {
            const b = o.getBoundingClientRect();
            return o !== el && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          })
          .map((o) => o.outerHTML.slice(0, 120));
      });
      expect(overlaps).toEqual([]);
      const frames = await readRenderedFrames(page);
      await page.clock.runFor(E2E_SHOOTING_STAR_FIRST_MAX_MS + 5_000);
      expect(await starPhase(page)).toBe("idle");
      expect(await readRenderedFrames(page)).toBe(frames);
      await steerStarPick(page, "click");
      await starButton(page).click();
      await expect(starWish(page)).toHaveAttribute("data-shooting-star-phase", "flying");
      await page.clock.runFor(2 * FLIGHT_STEP_MS);
      await expectBubbleOverWish(page);
      await shootNewYear(page, testInfo, `${size.name}-6-reduced-bubble.png`);
    });
  }

  test("NYSS7 the button says when there is nothing to open", async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openShootingStarSky(page, { size: PHONE, openIds: new Set() });
    await starButton(page).click();
    await expect(page.locator('[data-overlay-slot="panel"]').getByText(E2E_SHOOTING_STAR_EMPTY)).toBeVisible();
    await expect(starWish(page).getByRole("status")).toHaveText(E2E_SHOOTING_STAR_EMPTY);
    await shootNewYear(page, testInfo, "390x844-7-nothing-to-open.png");
    await expect(bubble(page)).toHaveCount(0);
  });
});
