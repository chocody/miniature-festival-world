import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { NEW_YEAR_E2E_TIME_PATH } from "./fixtures/newYearFixtures";
import { E2E_NEW_YEAR_FIREWORK_SHOW, E2E_SCENE_FIREWORKS_NAME } from "./fixtures/newYearPlazaFxFixtures";
import { locateNewYearFxTargets } from "./helpers/newYearPlazaFx";
import { openNewYearPlaza, type NewYearPlazaTier } from "./helpers/newYearScene";
import { sceneObjectVisible } from "./helpers/sceneProbe";

/**
 * MFW-148 (backlog 17-23): the midnight firework show. The page's fake clock also answers GET /api/time, so the show follows the
 * countdown's own server clock. Runs in the `new-year` Playwright project; the screenshots are for the owner's review.
 */
const SCENE = "[data-new-year-scene]";
const HUD = '[data-testid="new-year-countdown"]';
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
/** 23:59:20 Thai time: room for the page to load before midnight. */
const LOAD_AT = "2026-12-31T16:59:20.000Z";
/** 00:00:05: a visitor who opens the page in the middle of the show. */
const LATE_AT = "2026-12-31T17:00:05.000Z";
const MIDNIGHT_MS = Date.parse("2026-12-31T17:00:00.000Z");
const STARS_PER_ZONE = 30;
/** From one launch to a moment when the newest burst is open and older ones still fall. */
const OPEN_BURST_MS = 1_300;

async function openAt(page: Page, time: string, options: { zoneCount: number; tier: NewYearPlazaTier }): Promise<void> {
  await page.clock.install({ time: new Date(time) });
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_TIME_PATH,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, json: { now: await page.evaluate(() => new Date().toISOString()) } });
    },
  );
  await openNewYearPlaza(page, { ...options, starsPerZone: STARS_PER_ZONE });
  await expect(page.getByTestId("loading-screen")).toHaveCount(0, { timeout: 25_000 });
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-synced", "true");
}

interface ProbeObject {
  name: string;
  visible: boolean;
  count: number;
  instanceMatrix: { array: ArrayLike<number> };
  matrixWorld: { elements: number[] };
}
interface ProbeVector {
  set(x: number, y: number, z: number): ProbeVector;
  applyMatrix4(m: unknown): ProbeVector;
  project(camera: unknown): ProbeVector;
  x: number;
  y: number;
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeObject) => void): void } | null;
    camera: { position: { clone(): ProbeVector } } | null;
    renderer: { info: { render: { frame: number } } } | null;
  };
}

/** The drawn firework dots: how many, and the part of them on the screen; `frame` counts the frames drawn so far. */
async function readShow(page: Page): Promise<{ dots: number; onScreen: number; frame: number; sum: number }> {
  return page.evaluate((name) => {
    const probe = (window as unknown as ProbeWindow).__mfwProbe;
    const out = { dots: 0, onScreen: 0, frame: probe?.renderer?.info.render.frame ?? -1, sum: 0 };
    const camera = probe?.camera;
    if (!probe?.scene || !camera) return out;
    const v = camera.position.clone();
    probe.scene.traverse((o) => {
      if (o.name !== name || !o.visible) return;
      out.dots = o.count;
      for (let i = 0; i < o.count; i++) {
        const m = o.instanceMatrix.array;
        out.sum += m[16 * i] + m[16 * i + 12] + m[16 * i + 13];
        v.set(m[16 * i + 12], m[16 * i + 13], m[16 * i + 14]).applyMatrix4(o.matrixWorld).project(camera);
        if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) out.onScreen += 1;
      }
    });
    return out;
  }, E2E_SCENE_FIREWORKS_NAME);
}

async function shoot(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  await page.evaluate(() => document.getAnimations().forEach((a) => a instanceof CSSTransition && a.finish()));
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

/** Holds the page's clock at `launch` + OPEN_BURST_MS of the show, with the fireworks before it drawn as they went. */
async function holdMidShow(page: Page, tier: NewYearPlazaTier): Promise<void> {
  const interval = E2E_NEW_YEAR_FIREWORK_SHOW.intervalMs[tier];
  const sinceMidnight = (await page.evaluate(() => Date.now())) - MIDNIGHT_MS;
  // Far enough ahead that pauseAt never aims at the past, and that the pool has filled again after the page was busy loading.
  const index = Math.ceil((sinceMidnight + 5_000) / interval);
  await page.clock.pauseAt(new Date(MIDNIGHT_MS + index * interval));
  await page.clock.runFor(OPEN_BURST_MS);
}

test.describe.configure({ timeout: 120_000 });

for (const view of [
  { label: "high-phone", size: PHONE, tier: "HIGH" },
  { label: "medium-phone", size: PHONE, tier: "MEDIUM" },
  { label: "low-phone", size: PHONE, tier: "LOW" },
  { label: "high-desktop", size: DESKTOP, tier: "HIGH" },
  { label: "low-desktop", size: DESKTOP, tier: "LOW" },
] as const) {
  test(`NYSHOW1 ${view.label}: a late visitor joins the show in progress (screenshot)`, async ({ page }, testInfo) => {
    await page.setViewportSize(view.size);
    await openAt(page, LATE_AT, { zoneCount: 1, tier: view.tier });
    await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "show");
    await expect(page.locator(SCENE)).toHaveAttribute("data-firework-show", "on");
    await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "true");
    await holdMidShow(page, view.tier);
    const show = await readShow(page);
    expect(show.dots).toBeGreaterThan(0);
    expect(show.onScreen / show.dots).toBeGreaterThan(0.8);
    await shoot(page, testInfo, `firework-show-${view.label}.png`);
  });
}

test("NYSHOW2 LOW: midnight on an open page starts the show; the pads rest while it runs", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openAt(page, LOAD_AT, { zoneCount: 1, tier: "LOW" });
  const scene = page.locator(SCENE);
  const pads = (await locateNewYearFxTargets(page)).pads;
  await page.clock.pauseAt(new Date("2026-12-31T16:59:58.000Z"));
  await expect(scene).toHaveAttribute("data-firework-show", "off");
  await expect(scene).not.toHaveAttribute("data-firework-show-launches");
  await page.clock.runFor(2_100);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "show");
  await expect(scene).toHaveAttribute("data-firework-show", "on");
  await page.clock.runFor(400); // React draws the new phase in real time: the frames that follow it come now
  await expect(scene).toHaveAttribute("data-firework-show-launches", "1");
  await expect.poll(() => sceneObjectVisible(page, E2E_SCENE_FIREWORKS_NAME)).toBe(true);
  await page.mouse.click(pads[1]!.x, pads[1]!.y);
  await page.clock.runFor(100);
  await expect(scene).toHaveAttribute("data-scene-input", "TAP_INTERACT"); // the tap reached the scene and launched nothing
  await expect(scene).not.toHaveAttribute("data-new-year-fx-count");
});

test("NYSHOW3 LOW: the show ends by itself: no firework left, no more frames, and the pads work again", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openAt(page, "2026-12-31T17:00:40.000Z", { zoneCount: 1, tier: "LOW" });
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-firework-show", "on");
  await page.clock.pauseAt(new Date("2026-12-31T17:00:59.000Z"));
  await page.clock.runFor(2_500);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "greeting");
  await expect(scene).toHaveAttribute("data-firework-show", "off");
  await expect(scene).toHaveAttribute("data-sign-lit", "true");
  await page.clock.runFor(200);
  const before = await readShow(page);
  expect(before.dots).toBe(0);
  await page.clock.runFor(2_000);
  expect((await readShow(page)).frame).toBe(before.frame);
  const pads = (await locateNewYearFxTargets(page)).pads;
  await page.mouse.click(pads[1]!.x, pads[1]!.y);
  await page.clock.runFor(100);
  await expect(scene).toHaveAttribute("data-new-year-fx", "firework");
});

test("NYSHOW4 HIGH: a visitor in a higher sky zone sees the bursts in the sky in front of them (screenshot)", async ({ page }, testInfo) => {
  await page.setViewportSize(PHONE);
  await openAt(page, LATE_AT, { zoneCount: 6, tier: "HIGH" });
  const older = page.locator('[data-testid="zone-navigator"]').getByRole("button").first();
  await older.click();
  await page.clock.runFor(1_500); // the camera arrives
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", "5");
  await holdMidShow(page, "HIGH");
  const show = await readShow(page);
  expect(show.dots).toBeGreaterThan(0);
  expect(show.onScreen / show.dots).toBeGreaterThan(0.8);
  await shoot(page, testInfo, "firework-show-zone5-high-phone.png");
});

for (const view of [
  { label: "phone", size: PHONE },
  { label: "desktop", size: DESKTOP },
] as const) {
  test(`NYSHOW5 ${view.label}: reduced motion shows a still lit sky: no launch, no motion, no frames (screenshot)`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(view.size);
    await openAt(page, LATE_AT, { zoneCount: 1, tier: "HIGH" });
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-firework-show", "still");
    await expect.poll(async () => (await readShow(page)).dots).toBeGreaterThan(0);
    await page.clock.pauseAt(new Date("2026-12-31T17:00:30.000Z"));
    const before = await readShow(page);
    await page.clock.runFor(3_000);
    expect(await readShow(page)).toEqual(before);
    await expect(scene).not.toHaveAttribute("data-firework-show-launches");
    await shoot(page, testInfo, `firework-show-reduced-${view.label}.png`);
    await page.clock.fastForward(30_000);
    await page.clock.runFor(200);
    await expect(scene).toHaveAttribute("data-firework-show", "off");
    expect((await readShow(page)).dots).toBe(0);
  });
}
