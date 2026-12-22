import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { NEW_YEAR_E2E_TIME_PATH } from "./fixtures/newYearFixtures";
import { E2E_NEW_YEAR_SCENE_OBJECT_NAMES } from "./fixtures/newYearSceneFixtures";
import { openNewYearPlaza, type NewYearPlazaTier } from "./helpers/newYearScene";

/**
 * MFW-172 (backlog 17-35): the New Year night scene on a phone and a desktop, before and after midnight, and higher up the sky. The
 * page's fake clock also answers GET /api/time, so the "2027" sign follows the countdown's own server clock. Runs in the `new-year`
 * Playwright project; the screenshots are for the owner's review.
 */
const SCENE = "[data-new-year-scene]";
const HUD = '[data-testid="new-year-countdown"]';
const BEFORE_AT = "2026-12-29T09:47:00.000Z";
/** Ten seconds of the greeting are gone: the burst is over, the sign is fully lit. */
const GREETING_AT = "2026-12-31T17:00:10.000Z";
const STARS_PER_ZONE = 30;
/** Longer than the sign's fade (NEW_YEAR_SIGN_LIGHT.fadeMs). */
const FADE_ROOM_MS = 1_500;

interface ProbeObject {
  name: string;
  count?: number;
  instanceMatrix?: { count: number };
  material?: { emissiveIntensity?: number };
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: ProbeObject) => void): void } | null };
}

/** The sign's light as drawn: its emissive intensity, and whether the light pool in front of it is drawn. */
async function readSign(page: Page): Promise<{ intensity: number; pool: boolean } | null> {
  return page.evaluate(({ sculpture, lampPools }) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    const out = { intensity: Number.NaN, pool: false };
    scene.traverse((o) => {
      if (o.name === sculpture) out.intensity = o.material?.emissiveIntensity ?? Number.NaN;
      if (o.name === lampPools) out.pool = o.count === o.instanceMatrix?.count;
    });
    return out;
  }, E2E_NEW_YEAR_SCENE_OBJECT_NAMES);
}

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

async function shoot(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  // CSS transitions (the digits' glide, the veil) run on real time, not on Playwright's clock: jump to their end.
  await page.evaluate(() => document.getAnimations().forEach((a) => a instanceof CSSTransition && a.finish()));
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

test.describe.configure({ timeout: 90_000 });

for (const view of [
  { label: "phone", width: 390, height: 844, tier: "MEDIUM" },
  { label: "phone-low", width: 390, height: 844, tier: "LOW" },
  { label: "desktop", width: 1440, height: 900, tier: "HIGH" },
] as const) {
  test.describe(`${view.label} ${view.width}x${view.height}`, () => {
    test.use({ viewport: { width: view.width, height: view.height } });

    test(`NYNS1 ${view.label}: the sign is dim before midnight (screenshot)`, async ({ page }, testInfo) => {
      await openAt(page, BEFORE_AT, { zoneCount: 1, tier: view.tier });
      await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "before");
      await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "false");
      expect((await readSign(page))?.pool).toBe(false);
      await shoot(page, testInfo, `night-before-${view.label}.png`);
    });

    test(`NYNS2 ${view.label}: the sign is lit after midnight (screenshot)`, async ({ page }, testInfo) => {
      await openAt(page, GREETING_AT, { zoneCount: 1, tier: view.tier });
      await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", /^(show|greeting)$/);
      await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "true");
      await expect.poll(async () => (await readSign(page))?.pool).toBe(true);
      expect((await readSign(page))!.intensity).toBeGreaterThan(0);
      await shoot(page, testInfo, `night-after-${view.label}.png`);
    });

    test(`NYNS3 ${view.label}: higher zones are plain starry sky (screenshot)`, async ({ page }, testInfo) => {
      await openAt(page, BEFORE_AT, { zoneCount: 6, tier: view.tier });
      const older = page.locator('[data-testid="zone-navigator"]').getByRole("button").first();
      for (const zone of ["5", "4"]) {
        await older.click();
        await page.clock.runFor(FADE_ROOM_MS);
        await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", zone);
      }
      await page.clock.runFor(FADE_ROOM_MS);
      await shoot(page, testInfo, `night-zone4-${view.label}.png`);
    });
  });
}

test("NYNS4 midnight on an open page: the sign lights with the countdown's own phase", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAt(page, "2026-12-31T16:59:20.000Z", { zoneCount: 1, tier: "LOW" });
  await page.clock.pauseAt(new Date("2026-12-31T16:59:59.000Z"));
  await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "false");
  await page.clock.runFor(FADE_ROOM_MS);
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-phase", "show");
  await expect(page.locator(SCENE)).toHaveAttribute("data-sign-lit", "true");
  await page.clock.runFor(FADE_ROOM_MS);
  await expect.poll(async () => (await readSign(page))?.pool).toBe(true);
});
