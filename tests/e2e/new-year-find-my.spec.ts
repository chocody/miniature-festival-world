import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readCamera } from "./helpers/cameraProbe";
import { newYearE2eItemId } from "./fixtures/newYearFixtures";
import {
  NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X,
  NEW_YEAR_E2E_FIND_MY_EDGE_SLOT,
  NEW_YEAR_E2E_FIND_MY_EDGE_ZONE,
  NEW_YEAR_E2E_FIND_MY_FOUND,
} from "./fixtures/newYearFindMyFixtures";
import { E2E_NEW_YEAR_ALL_ZONES, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS } from "./fixtures/newYearStarFixtures";
import { E2E_NEW_YEAR_SCENE_OBJECT_NAMES } from "./fixtures/newYearSceneFixtures";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { readFoundStar, seedNewYearOwnStars } from "./helpers/newYearFindMy";
import { openNewYearStarSky } from "./helpers/newYearStars";
import { E2E_KRATHONG_MARK_SCALE, listRingAndHaloMeshes } from "./helpers/sceneProbe";
import { E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/*
 * MFW-144 (backlog 17.19): Find My in the 6-zone New Year sky. From the newest zone, Find My loads zone 2, travels up and pans to the
 * edge star (slot 32, u = 88/4096), which is marked by the existing 1.2x size-up (no ring). Polls DOM / probe values only
 * (SwiftShader is slow); never a fixed wait or a fixed-coordinate tap.
 */
const SCENE = "[data-new-year-scene]";
const NAV = '[data-testid="zone-navigator"]';
const STATUS = '[data-testid="find-my-status"]';
const NEWEST_ZONE = 6;
const OWN_ID = newYearE2eItemId(NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, NEW_YEAR_E2E_FIND_MY_EDGE_SLOT);
/** Test only: camera x read back through the probe. */
const PAN_TOLERANCE = 1e-3;
/** Test only: Float32 instance buffer precision for the mark ratio. */
const SCALE_TOLERANCE = 1e-6;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
const TEST_TIMEOUT_MS = 180_000;

async function openAtNewestZone(page: Page, tier: "LOW" | "HIGH"): Promise<void> {
  await seedNewYearOwnStars(page, [{ zoneId: NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, slot: NEW_YEAR_E2E_FIND_MY_EDGE_SLOT }]);
  await openNewYearStarSky(page, { tier, fullZoneIds: E2E_NEW_YEAR_ALL_ZONES });
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(NEWEST_ZONE));
}

/** One own entry, so the button goes straight to it (no list); then the found status and zone 2. */
async function findMine(page: Page): Promise<void> {
  await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
  await expect(page.locator('[data-testid="my-creations-list"]')).toHaveCount(0);
  await expect(page.locator(STATUS)).toHaveAttribute("data-find-my-status", "found");
  await expect(page.locator(STATUS)).toHaveText(NEW_YEAR_E2E_FIND_MY_FOUND);
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(NEW_YEAR_E2E_FIND_MY_EDGE_ZONE));
  await expect(page.locator(NAV)).toHaveAttribute("data-zone-id", String(NEW_YEAR_E2E_FIND_MY_EDGE_ZONE));
}

/** The camera ends on the star's x, and the star is in view, topmost-is-canvas (tappable) and marked 1.2x. */
async function expectFoundAndMarked(page: Page, timeout?: number): Promise<void> {
  await expect
    .poll(async () => Math.abs(((await readCamera(page))?.x ?? Number.NaN) - NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X) <= PAN_TOLERANCE, { timeout })
    .toBe(true);
  await expect
    .poll(
      async () => {
        const star = await readFoundStar(page, OWN_ID);
        if (star === null) return null;
        return { inView: star.inView, hit: star.hit, marked: Math.abs(star.markRatio - E2E_KRATHONG_MARK_SCALE) <= SCALE_TOLERANCE };
      },
      { timeout },
    )
    .toEqual({ inView: true, hit: true, marked: true });
  // No ring or halo marks the star; the plaza's own ring path (a static shell mesh) is the only ring in the scene.
  await expect.poll(async () => (await listRingAndHaloMeshes(page))?.filter((n) => n !== E2E_NEW_YEAR_SCENE_OBJECT_NAMES.ringPath)).toEqual([]);
  // Find My focuses; it never opens the wish bubble or the popup.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
}

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE });

  test("FY1 LOW phone: Find My cuts to zone 2 and pans onto the edge star, marked 1.2x without rings", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openAtNewestZone(page, "LOW");
    await findMine(page);
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "true");
    await expectFoundAndMarked(page);
  });
});

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference", viewport: PHONE });

  test("FY2 LOW phone: the flight ends at zone 2 on the edge star, marked 1.2x after the bounce", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openAtNewestZone(page, "LOW");
    await findMine(page);
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "false");
    await expectFoundAndMarked(page, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
  });
});

test.describe("screenshots", () => {
  test.use({ reducedMotion: "reduce" });

  for (const size of [
    { name: "phone", viewport: PHONE, tier: "LOW" },
    { name: "desktop", viewport: DESKTOP, tier: "HIGH" },
  ] as const) {
    test(`FY3 ${size.name}: before and after Find My (HUD visible)`, async ({ page }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await page.setViewportSize(size.viewport);
      await openAtNewestZone(page, size.tier);
      await shoot(page, testInfo, `find-my-${size.name}-before`);
      await findMine(page);
      await expectFoundAndMarked(page);
      await shoot(page, testInfo, `find-my-${size.name}-found`);
    });
  }
});
