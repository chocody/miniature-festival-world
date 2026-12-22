import { expect, test, type Locator, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_GIFT_BUTTON_NAME } from "./fixtures/christmasGiftFixtures";
import { CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS } from "./fixtures/christmasGuidingStarFixtures";
import { makeChristmasInspectBandBody } from "./fixtures/christmasInspectFixtures";
import { CHRISTMAS_E2E_LOAD_RADIUS, e2eRailValueText } from "./fixtures/christmasRailFixtures";
import { mouseDragHold, readCamera, touchDrag } from "./helpers/cameraProbe";
import { CHRISTMAS_E2E_NAV_DOWN, CHRISTMAS_E2E_NAV_MIN_TARGET_PX, CHRISTMAS_E2E_NAV_UP } from "./helpers/christmasNavigator";
import { openOverviewTree, OVERVIEW_SCENE } from "./helpers/christmasOverview";
import { askedZones, drawnFrames, nextFrames, rail, railFrame, watchDrawnFrames } from "./helpers/christmasRail";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { waitForCameraRest } from "./helpers/sceneProbe";
import { E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/** MFW-174 (backlog 16.50): the navigator's small tree, dragged to any height. */
const SMALL = { name: "small", width: 360, height: 640 } as const;
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;
const TALL = 40;
/** Test only: a pixel of rounding. */
const PX = 1;

const scene = (page: Page) => page.locator(OVERVIEW_SCENE);
const expectBand = (page: Page, band: number) => expect(scene(page)).toHaveAttribute("data-tree-current-band", String(band), { timeout: 20_000 });

async function boxOf(l: Locator) {
  const box = await l.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}
async function centreOf(l: Locator) {
  const b = await boxOf(l);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
const yawOf = (c: { x: number; z: number }) => Math.atan2(c.x, c.z);
const settledBand = async (page: Page) => Number(await rail(page).getAttribute("data-band"));
const windowOf = (band: number, n: number) =>
  Array.from({ length: 2 * CHRISTMAS_E2E_LOAD_RADIUS + 1 }, (_, i) => band - CHRISTMAS_E2E_LOAD_RADIUS + i).filter((b) => b >= 1 && b <= n);

for (const size of [SMALL, PHONE, DESKTOP]) {
  for (const { bands, own } of [
    { bands: 2, own: [1] },
    { bands: 12, own: [2, 7, 12] },
    { bands: TALL, own: [3, 21, 22, 38] },
  ]) {
    test(`TR1 screenshot ${bands} bands ${size.name}`, async ({ page }, testInfo) => {
      await openOverviewTree(page, { bands, own, size });
      const r = await boxOf(rail(page));
      const shoot = async (name: string) => {
        const file = `christmas-rail-${bands}-${size.name}-${name}.png`;
        const path = testInfo.outputPath(file);
        await page.screenshot({ path });
        await testInfo.attach(file, { path, contentType: "image/png" });
      };
      await shoot("newest");
      if (bands === 2) return;
      await page.mouse.click(r.x + r.width / 2, r.y + r.height * 0.55);
      await waitForCameraRest(page);
      await expect(scene(page)).not.toHaveAttribute("data-tree-passing-band", /./);
      await page.waitForLoadState("networkidle");
      await shoot("middle");
    });
  }
}

for (const by of ["touch", "mouse"] as const) {
  test(`TR2 a drag by ${by} moves the camera with the finger; only the band where it ends is loaded`, async ({ page }, testInfo) => {
    const requests = await openOverviewTree(page, { bands: TALL, own: [21], size: PHONE, tier: "LOW" });
    await page.waitForLoadState("networkidle");
    const before = (await readCamera(page))!;
    const asked = requests.length;
    await watchDrawnFrames(page, TALL);
    const track = await boxOf(rail(page));
    const from = await centreOf(railFrame(page));
    const delta = { x: 60, y: -track.height * 0.6 }; // it leaves the rail sideways: the finger keeps the frame
    const steps = 30;
    let end: () => Promise<void>;
    if (by === "touch") ({ end } = await touchDrag(page, from, delta, steps));
    else {
      await mouseDragHold(page, from, delta, steps);
      end = () => page.mouse.up();
    }
    await nextFrames(page);

    // The camera is where the finger is, still held, on the same side of the tree.
    const held = (await readCamera(page))!;
    expect(held.y).toBeGreaterThan(before.y + 60);
    expect(yawOf(held)).toBeCloseTo(yawOf(before), 6);
    const frame = await centreOf(railFrame(page));
    expect(Math.abs(frame.y - (from.y + delta.y))).toBeLessThanOrEqual(8); // it began cut off at the foot of the tree
    const band = await settledBand(page);
    expect(band).toBeGreaterThan(8);
    expect(band).toBeLessThan(22);
    await expect(rail(page)).toHaveAttribute("aria-valuetext", new RegExp(`^${e2eRailValueText(band, TALL)}`));
    expect(await scene(page).getAttribute("data-tree-current-band")).toBe(String(TALL));
    await page.waitForTimeout(700); // holding still is not letting go
    expect(requests.slice(asked)).toEqual([]);

    const path = testInfo.outputPath(`christmas-rail-${TALL}-phone-held-by-${by}.png`);
    await page.screenshot({ path });

    await end();
    await expectBand(page, band);
    await page.waitForLoadState("networkidle");
    expect(new Set(askedZones(requests.slice(asked)))).toEqual(new Set(windowOf(band, TALL)));
    expect(askedZones(requests.slice(asked))).toHaveLength(windowOf(band, TALL).length);
    const after = (await readCamera(page))!;
    expect(after.y).toBeCloseTo(held.y, 3); // it stays under the finger's last place

    // Every frame on the way had the tree under it, and they were many places, not one jump.
    const frames = await drawnFrames(page);
    expect(frames.filter((f) => f.bare.length > 0)).toEqual([]);
    expect(new Set(frames.map((f) => Math.round(f.y))).size).toBeGreaterThan(5);
    expect(await page.evaluate(() => [window.scrollY, window.visualViewport?.scale])).toEqual([0, 1]);
  });
}

test("TR3 a tap on the rail flies there over plain tiers and loads only that place", async ({ page }) => {
  const requests = await openOverviewTree(page, { bands: TALL, size: PHONE, tier: "LOW" });
  await page.waitForLoadState("networkidle");
  const asked = requests.length;
  await watchDrawnFrames(page, TALL);
  const track = await boxOf(rail(page));
  await page.mouse.click(track.x + track.width / 2, track.y + track.height * 0.3);
  await waitForCameraRest(page);
  const band = await settledBand(page);
  expect(band).toBeGreaterThan(9);
  expect(band).toBeLessThan(15);
  await expectBand(page, band);
  await page.waitForLoadState("networkidle");
  expect(new Set(askedZones(requests.slice(asked)))).toEqual(new Set(windowOf(band, TALL)));
  expect((await drawnFrames(page)).filter((f) => f.bare.length > 0)).toEqual([]);
  await expect(scene(page)).not.toHaveAttribute("data-tree-passing-band", /./);
  const frame = await centreOf(railFrame(page));
  expect(Math.abs(frame.y - (track.y + track.height * 0.3))).toBeLessThanOrEqual(3);
});

test("TR4 the keyboard: arrows, Page Up, Home and End; held keys ask for nothing on the way", async ({ page }) => {
  const requests = await openOverviewTree(page, { bands: TALL, own: [1], size: DESKTOP, tier: "LOW" });
  await page.waitForLoadState("networkidle");
  await rail(page).focus();
  await page.keyboard.press("ArrowUp");
  await expectBand(page, TALL - 1);
  await page.keyboard.press("PageUp");
  await expectBand(page, TALL - 6);
  await waitForCameraRest(page);
  await page.waitForLoadState("networkidle");
  const asked = requests.length;
  await page.keyboard.down("ArrowUp");
  for (let i = 0; i < 11; i++) await page.keyboard.down("ArrowUp");
  await expect(rail(page)).toHaveAttribute("aria-valuenow", String(TALL - 18));
  await waitForCameraRest(page);
  expect(requests.slice(asked)).toEqual([]);
  await page.keyboard.up("ArrowUp");
  await expectBand(page, TALL - 18);
  await page.waitForLoadState("networkidle");
  expect(new Set(askedZones(requests.slice(asked)))).toEqual(new Set(windowOf(TALL - 18, TALL)));
  await page.keyboard.press("Home");
  await expectBand(page, 1);
  await expect(rail(page)).toHaveAttribute("aria-valuetext", new RegExp(`^${e2eRailValueText(1, TALL)} .+`));
  await waitForCameraRest(page);
  await expect(railFrame(page)).toHaveAttribute("style", /top:\s*0%/);
  await page.keyboard.press("End");
  await expectBand(page, TALL);
});

test("TR5 the frame follows every other way of travelling", async ({ page }) => {
  await openOverviewTree(page, { bands: 12, own: [2], size: PHONE, tier: "LOW" });
  const at = async () => (await centreOf(railFrame(page))).y;
  const newest = await at();
  await page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP }).click();
  await expectBand(page, 11);
  await waitForCameraRest(page);
  const oneUp = await at();
  expect(oneUp).toBeLessThan(newest - PX);
  const { end } = await touchDrag(page, { x: 250, y: 300 }, { x: 0, y: 260 }, 10); // pulls the tree down: up the tree
  await end();
  await waitForCameraRest(page);
  const dragged = await at();
  expect(dragged).toBeLessThan(oneUp - PX);
  await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
  await expectBand(page, 2);
  await waitForCameraRest(page);
  await expect.poll(at, { timeout: 20_000 }).toBeLessThan(dragged - PX);
  const mark = await centreOf(page.getByTestId("band-gauge-mark"));
  const frame = await boxOf(railFrame(page));
  expect(mark.y).toBeGreaterThan(frame.y);
  expect(mark.y).toBeLessThan(frame.y + frame.height);
});

for (const by of ["drag", "key"] as const) {
  test(`TR7 the rail takes the camera from a gift's flight (${by}): the star goes and nothing opens`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.clock.install();
    await openOverviewTree(page, { bands: 12, size: PHONE, tier: "LOW", bandBody: makeChristmasInspectBandBody });
    await page.clock.pauseAt(Date.now() + 120_000);
    await page.getByRole("button", { name: CHRISTMAS_E2E_GIFT_BUTTON_NAME }).click();
    const gift = page.getByTestId("gift-wish");
    await expect(gift).toHaveAttribute("data-gift-phase", "flying");
    for (let i = 0; i < 4; i++) await page.clock.runFor(CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS);
    await expect(scene(page)).toHaveAttribute("data-guiding-star", "lead");
    if (by === "drag") {
      const track = await boxOf(rail(page));
      await mouseDragHold(page, { x: track.x + 20, y: track.y + track.height * 0.2 }, { x: 0, y: track.height * 0.3 }, 5);
    } else {
      await rail(page).focus();
      await page.keyboard.down("Home");
    }
    await expect(gift).toHaveAttribute("data-gift-phase", "idle");
    await expect(scene(page)).toHaveAttribute("data-guiding-star", "idle");
    if (by === "drag") await page.mouse.up();
    else await page.keyboard.up("Home");
    const band = await settledBand(page);
    await page.clock.resume();
    await expectBand(page, by === "key" ? 1 : band);
    await waitForCameraRest(page);
    await page.waitForTimeout(2_500); // longer than any flight
    await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
    expect(await scene(page).getAttribute("data-guiding-star-landings")).toBeNull();
    await expectBand(page, by === "key" ? 1 : band);
  });
}

for (const size of [SMALL, PHONE, DESKTOP]) {
  test(`TR6 nothing overlaps at ${size.name}`, async ({ page }) => {
    await openOverviewTree(page, { bands: TALL, own: [3], size, tier: "LOW" });
    const controls: Record<string, Locator> = {
      up: page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP }),
      rail: rail(page),
      down: page.getByRole("button", { name: CHRISTMAS_E2E_NAV_DOWN }),
      panel: page.locator('[data-overlay-slot="panel"]'),
    };
    const column = page.locator('[data-overlay-slot="corner"]').locator("button:visible, summary:visible");
    for (let i = 0; i < (await column.count()); i++) controls[`column ${i}`] = column.nth(i);
    expect(Object.keys(controls).length).toBeGreaterThanOrEqual(10); // the gift button and the festival chip included
    const boxes = await Promise.all(Object.entries(controls).map(async ([name, l]) => ({ name, ...(await boxOf(l)) })));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect({ a: a.name, b: b.name, apart }).toEqual({ a: a.name, b: b.name, apart: true });
      }
    }
    // The navigator's card too: the festival chip used to touch it.
    const card = await boxOf(page.locator('[data-overlay-slot="top"]'));
    for (const b of boxes.filter((x) => x.name.startsWith("column"))) expect(b.x + b.width).toBeLessThanOrEqual(card.x);
    const r = boxes.find((b) => b.name === "rail")!;
    expect(r.width).toBeGreaterThanOrEqual(CHRISTMAS_E2E_NAV_MIN_TARGET_PX);
    expect(r.height).toBeGreaterThanOrEqual(CHRISTMAS_E2E_NAV_MIN_TARGET_PX);
    const scroll = await page.locator('[data-overlay-slot="top"]').evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(scroll).toBeLessThanOrEqual(0);
  });
}
