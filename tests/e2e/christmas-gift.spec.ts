import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH } from "./fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_GIFT_BUTTON_NAME,
  CHRISTMAS_E2E_GIFT_EMPTY,
  CHRISTMAS_E2E_GIFT_FAILED,
  CHRISTMAS_E2E_GIFT_MAX_LOADS,
  CHRISTMAS_E2E_REPORT_LABEL,
} from "./fixtures/christmasGiftFixtures";
import { CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS } from "./fixtures/christmasGuidingStarFixtures";
import { christmasInspectItemId, christmasInspectWish, makeChristmasInspectBandBody } from "./fixtures/christmasInspectFixtures";
import { readGuidingStar } from "./helpers/christmasGuidingStar";
import { readBubbleBox, readOrnamentPoint } from "./helpers/christmasOrnamentInspect";
import { expectOverview, openOverviewTree, OVERVIEW_SCENE, overviewButton, type OverviewTreeOptions } from "./helpers/christmasOverview";
import { readRenderedFrames } from "./helpers/christmasTreeLights";
import { E2E_MIN_TOUCH_TARGET_PX, waitForCameraRest } from "./helpers/sceneProbe";
import { E2E_BUBBLE_ALIGN_TOLERANCE_PX, E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/** MFW-175 (backlog 16.51): the gift button opens someone's public wish. */
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const SMALL = { name: "small", width: 360, height: 640 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;
const BANDS = 12;
/** The only wish of these trees, far from the bands loaded at the start; the pick is steered to its band. */
const WISH = { band: 4, index: 5 } as const;
const WISH_ID = christmasInspectItemId(WISH.band, WISH.index);
const WISH_TEXT = christmasInspectWish(WISH.index);
/** Far more stepped frames than any flight needs, and a picture on the way. */
const MAX_FRAMES = 60;
const MID_FLIGHT_FRAME = 8;
const TEST_TIMEOUT_MS = 180_000;

test.describe.configure({ timeout: TEST_TIMEOUT_MS }); // the CI renderer needs more than the default 30 s for some of these

const giftButton = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_GIFT_BUTTON_NAME });
const gift = (page: Page) => page.getByTestId("gift-wish");
const bubble = (page: Page) => page.getByTestId(E2E_WISH_BUBBLE_TESTID);
const scene = (page: Page) => page.locator(OVERVIEW_SCENE);
const step = (page: Page) => page.clock.runFor(CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS);
const zonesOf = (requests: readonly string[]) =>
  requests.filter((r) => r.startsWith(CHRISTMAS_E2E_CREATIONS_PATH)).map((r) => Number(new URL(r, "http://x").searchParams.get("zone")));

/** A tree whose only open wishes are those of `open`; every other ornament has none. Returns the live request list. */
async function openGiftTree(page: Page, o: OverviewTreeOptions, open: ReadonlySet<string> = new Set([WISH_ID])): Promise<string[]> {
  const requests = await openOverviewTree(page, {
    ...o,
    bandBody: (band) => {
      const body = makeChristmasInspectBandBody(band);
      return { ...body, items: body.items.map((item) => (open.has((item as { id: string }).id) ? item : { ...(item as object), publicWishText: null })) };
    },
  });
  return requests;
}

/** The next click's pick tries WISH.band first: Math.random is scripted for that click only (one swap of the pick's shuffle). */
const steerPick = (page: Page) =>
  page.evaluate((swapAt) => {
    const real = Math.random;
    let calls = 0;
    window.addEventListener("click", () => void (Math.random = () => (calls++ === swapAt ? 0 : 0.999_999)), { capture: true, once: true });
    window.addEventListener("click", () => void (Math.random = real), { once: true });
  }, BANDS - WISH.band);

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const file = `christmas-gift-${name}.png`;
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

async function expectBubbleOverWish(page: Page): Promise<void> {
  await expect(bubble(page)).toBeVisible();
  await expect(bubble(page)).toContainText(WISH_TEXT);
  await expect(bubble(page).getByRole("button", { name: CHRISTMAS_E2E_REPORT_LABEL })).toBeVisible();
  const [box, at] = [await readBubbleBox(page), await readOrnamentPoint(page, WISH_ID)];
  expect(Math.abs(box!.cx - at!.x)).toBeLessThanOrEqual(E2E_BUBBLE_ALIGN_TOLERANCE_PX);
  expect(box!.bottom).toBeLessThan(at!.y);
  expect(at!.facing).toBeGreaterThan(0);
}

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const size of [PHONE, SMALL, DESKTOP]) {
    test(`GF1 ${size.name}: the star leads to a wish far up the tree and its bubble opens; few requests, no mark`, async ({ page }, testInfo) => {
      await page.clock.install();
      const requests = await openGiftTree(page, { bands: BANDS, own: [BANDS], size });
      await shoot(page, testInfo, `${size.name}-button`);
      const asked = requests.length;
      await page.clock.pauseAt(Date.now() + TEST_TIMEOUT_MS);
      await steerPick(page);
      await giftButton(page).click();
      await expect(gift(page)).toHaveAttribute("data-gift-phase", "flying");
      let frames = 0;
      while ((await gift(page).getAttribute("data-gift-phase")) === "flying") {
        expect(++frames).toBeLessThan(MAX_FRAMES);
        await expect(bubble(page)).toHaveCount(0);
        await step(page);
        if (frames === MID_FLIGHT_FRAME) {
          expect(await readGuidingStar(page)).toMatchObject({ visible: true, clear: true });
          await expect(giftButton(page)).toHaveAttribute("aria-pressed", "true");
          await shoot(page, testInfo, `${size.name}-flight`);
        }
      }
      expect(frames).toBeGreaterThan(MID_FLIGHT_FRAME);
      await expect(scene(page)).toHaveAttribute("data-guiding-star-landings", "1");
      await expect(scene(page)).toHaveAttribute("data-tree-current-band", String(WISH.band));
      for (let i = 0; i < MID_FLIGHT_FRAME; i++) await step(page);
      await expectBubbleOverWish(page);
      await shoot(page, testInfo, `${size.name}-bubble`);
      // One request for the pick, then only the bands around it.
      const zones = zonesOf(requests.slice(asked));
      expect(zones[0]).toBe(WISH.band);
      expect(zones.slice(1).sort((a, b) => a - b)).toEqual([2, 3, 5, 6]);
    });
  }

  test("GF2 from the overview it dives in and opens the wish", async ({ page }) => {
    await openGiftTree(page, { bands: BANDS, size: PHONE });
    await overviewButton(page).click();
    await expectOverview(page, "open");
    await steerPick(page);
    await giftButton(page).click();
    await expect(bubble(page)).toContainText(WISH_TEXT, { timeout: 30_000 });
    await expectOverview(page, "closed");
    await expect(scene(page)).toHaveAttribute("data-tree-current-band", String(WISH.band));
  });

  test("GF3 a second press calls it back: the star goes, the camera stops, nothing opens and the scene is still", async ({ page }) => {
    await page.clock.install();
    await openGiftTree(page, { bands: BANDS, size: PHONE });
    await page.clock.pauseAt(Date.now() + TEST_TIMEOUT_MS);
    await steerPick(page);
    await giftButton(page).click();
    await expect(gift(page)).toHaveAttribute("data-gift-phase", "flying");
    for (let i = 0; i < MID_FLIGHT_FRAME; i++) await step(page);
    expect(await readGuidingStar(page)).toMatchObject({ visible: true });
    await giftButton(page).click();
    await expect(gift(page)).toHaveAttribute("data-gift-phase", "idle");
    await expect(scene(page)).toHaveAttribute("data-guiding-star", "idle");
    await page.clock.resume();
    await waitForCameraRest(page);
    expect(await readGuidingStar(page)).toMatchObject({ visible: false, quads: 0 });
    await expect(bubble(page)).toHaveCount(0);
    expect(await scene(page).getAttribute("data-guiding-star-landings")).toBeNull();
    const frames = await readRenderedFrames(page);
    await page.clock.runFor(1_000);
    expect((await readRenderedFrames(page)) - frames).toBeLessThan(30); // the snowfall's own slow redraws at most
  });
});

for (const size of [PHONE, SMALL, DESKTOP]) {
  test(`GF4 ${size.name}: a tree without a wish says so once, after a few requests at most; no connection has its own line`, async ({ page }, testInfo) => {
    const requests = await openGiftTree(page, { bands: BANDS, size }, new Set());
    const asked = requests.length;
    await giftButton(page).click();
    const line = page.locator('[data-overlay-slot="panel"]').getByText(CHRISTMAS_E2E_GIFT_EMPTY);
    await expect(line).toBeVisible();
    await expect(gift(page).getByRole("status")).toHaveText(CHRISTMAS_E2E_GIFT_EMPTY);
    await expect(gift(page)).toHaveAttribute("data-gift-phase", "idle");
    await shoot(page, testInfo, `${size.name}-empty`);
    expect(zonesOf(requests.slice(asked))).toHaveLength(CHRISTMAS_E2E_GIFT_MAX_LOADS);
    await expect(bubble(page)).toHaveCount(0);
    await page.route((url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH, (route) => route.abort());
    await giftButton(page).click();
    await expect(page.locator('[data-overlay-slot="panel"]').getByText(CHRISTMAS_E2E_GIFT_FAILED)).toBeVisible();
    await expect(line).toHaveCount(0);
  });

  test(`GF5 ${size.name}: a 44 px button that covers nothing and is covered by nothing`, async ({ page }) => {
    await openGiftTree(page, { bands: BANDS, own: [BANDS], size });
    const box = (await giftButton(page).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(E2E_MIN_TOUCH_TARGET_PX);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    const overlaps = await giftButton(page).evaluate((el) => {
      const a = el.getBoundingClientRect();
      const others = document.querySelectorAll(
        '[data-testid="overlay-layer"] :is(button, a, summary, input), [data-overlay-slot="panel"], [data-overlay-slot="top"]:has(nav:not([hidden]))',
      );
      return [...others]
        .filter((o) => {
          const b = o.getBoundingClientRect();
          return o !== el && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        })
        .map((o) => o.outerHTML.slice(0, 120));
    });
    expect(overlaps).toEqual([]);
    expect(await giftButton(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    })).toBe(true);
  });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("GF6 the camera cuts and the bubble opens, without a star", async ({ page }) => {
    await openGiftTree(page, { bands: BANDS, size: PHONE });
    await steerPick(page);
    await giftButton(page).click();
    await expect(bubble(page)).toContainText(WISH_TEXT);
    await expectBubbleOverWish(page);
    expect(await readGuidingStar(page)).toMatchObject({ visible: false, quads: 0 });
    expect(await scene(page).getAttribute("data-guiding-star-landings")).toBeNull();
  });
});
