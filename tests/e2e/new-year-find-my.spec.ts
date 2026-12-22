import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readCamera } from "./helpers/cameraProbe";
import { newYearE2eItemId } from "./fixtures/newYearFixtures";
import {
  NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X,
  NEW_YEAR_E2E_FIND_MY_EDGE_REST_SCALE,
  NEW_YEAR_E2E_FIND_MY_EDGE_SLOT,
  NEW_YEAR_E2E_FIND_MY_EDGE_ZONE,
  NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM,
  NEW_YEAR_E2E_FIND_MY_FOUND,
  NEW_YEAR_E2E_NAV_UP,
} from "./fixtures/newYearFindMyFixtures";
import { E2E_NEW_YEAR_ALL_ZONES, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS } from "./fixtures/newYearStarFixtures";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { readFoundStar, seedNewYearOwnStars } from "./helpers/newYearFindMy";
import { NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH, skyStroke } from "./helpers/newYearSkyCamera";
import { openNewYearStarSky } from "./helpers/newYearStars";
import { E2E_NEW_YEAR_START_CREATE_LABEL } from "./fixtures/newYearCustomizerFixtures";
import { E2E_KRATHONG_MARK_SCALE, listRingAndHaloMeshes } from "./helpers/sceneProbe";
import { E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/*
 * MFW-144 (backlog 17.19): Find My in the 6-zone New Year sky. From the newest zone, Find My loads zone 2, travels up and pans to the
 * edge star (slot 51, u = 147/4096), which is marked by the existing 1.2x size-up (no ring). MFW-178: it also zooms in on the star and
 * stays there; a drag, a pinch, the navigator or leaving the world goes back to the normal zoom. Polls DOM / probe values only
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
/** Test only: camera zoom over the normal zoom. */
const ZOOM_TOLERANCE = 1e-6;
/** Test only: rendered zooms strictly between the zoomed and the normal view that prove an eased way back. */
const MIN_EASED_FRAMES = 3;
/** Test only: CSS px of the drag that ends the zoom. */
const DRAG_PX = 60;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
const TEST_TIMEOUT_MS = 180_000;

const cameraZoom = async (page: Page) => (await readCamera(page))?.zoom ?? Number.NaN;

/** Opens the sky and returns the normal camera zoom. */
async function openAtNewestZone(page: Page, tier: "LOW" | "HIGH"): Promise<number> {
  await seedNewYearOwnStars(page, [{ zoneId: NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, slot: NEW_YEAR_E2E_FIND_MY_EDGE_SLOT }]);
  await openNewYearStarSky(page, { tier, fullZoneIds: E2E_NEW_YEAR_ALL_ZONES });
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(NEWEST_ZONE));
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-zoom", "out");
  return cameraZoom(page);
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

/** The camera is `times` closer than the normal view, and the scene says so. */
async function expectZoom(page: Page, normal: number, times: number, timeout?: number): Promise<void> {
  await expect(page.locator(SCENE)).toHaveAttribute("data-sky-zoom", times === 1 ? "out" : "in");
  await expect.poll(async () => Math.abs((await cameraZoom(page)) / normal - times) <= ZOOM_TOLERANCE, { timeout }).toBe(true);
}

/** Logs the camera zoom of every animation frame from now on (browser side). */
async function recordZoom(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __mfwZoomLog?: number[]; __mfwProbe?: { camera: { zoom: number } | null } };
    const log: number[] = [];
    w.__mfwZoomLog = log;
    const step = () => {
      const zoom = w.__mfwProbe?.camera?.zoom;
      if (zoom !== undefined && log[log.length - 1] !== zoom) log.push(zoom);
      if (w.__mfwZoomLog === log) requestAnimationFrame(step);
    };
    step();
  });
}
/** The different zooms since recordZoom, in order. */
const readZoomLog = (page: Page) => page.evaluate(() => (window as unknown as { __mfwZoomLog?: number[] }).__mfwZoomLog ?? []);

/** The camera ends on the star's x, and the star is in view, topmost-is-canvas (tappable) and marked 1.2x. */
async function expectFoundAndMarked(page: Page, timeout?: number): Promise<void> {
  await expect
    .poll(async () => Math.abs(((await readCamera(page))?.x ?? Number.NaN) - NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X) <= PAN_TOLERANCE, { timeout })
    .toBe(true);
  await expect
    .poll(
      async () => {
        const star = await readFoundStar(page, OWN_ID, NEW_YEAR_E2E_FIND_MY_EDGE_REST_SCALE);
        if (star === null) return null;
        return { inView: star.inView, hit: star.hit, marked: Math.abs(star.markRatio - E2E_KRATHONG_MARK_SCALE) <= SCALE_TOLERANCE };
      },
      { timeout },
    )
    .toEqual({ inView: true, hit: true, marked: true });
  // No ring or halo marks the star (the plaza's ring path is part of the ground mesh since MFW-172).
  await expect.poll(async () => await listRingAndHaloMeshes(page)).toEqual([]);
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

  test("FY1 LOW phone: Find My cuts to the zoomed view of the edge star in zone 2, marked 1.2x without rings; a drag cuts back", async ({
    page,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const normal = await openAtNewestZone(page, "LOW");
    await recordZoom(page);
    await findMine(page);
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "true");
    await expectFoundAndMarked(page);
    await expectZoom(page, normal, NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM);
    await skyStroke(page, 0, DRAG_PX);
    await expectZoom(page, normal, 1);
    // Two views and nothing between them.
    expect(await readZoomLog(page)).toHaveLength(3);
  });
});

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const [id, name, viewport] of [
    ["FY2", "phone", PHONE],
    ["FY4", "desktop", DESKTOP],
  ] as const) {
    test(`${id} LOW ${name}: the flight ends zoomed in on the edge star; a drag eases back to the normal zoom inside the pan bounds`, async ({
      page,
    }) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await page.setViewportSize(viewport);
      const normal = await openAtNewestZone(page, "LOW");
      await findMine(page);
      await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "false");
      await expectFoundAndMarked(page, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
      await expectZoom(page, normal, NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);

      await recordZoom(page);
      await skyStroke(page, 0, DRAG_PX);
      await expectZoom(page, normal, 1, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
      const zooms = await readZoomLog(page);
      expect(zooms.filter((z) => z > normal * 1.01 && z < normal * NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM * 0.99).length).toBeGreaterThanOrEqual(
        MIN_EASED_FRAMES,
      );
      for (let i = 1; i < zooms.length; i++) expect(zooms[i]).toBeLessThanOrEqual(zooms[i - 1]);
      await expect.poll(async () => Math.abs((await readCamera(page))!.x) <= NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH + PAN_TOLERANCE).toBe(true);
    });
  }

  test("FY5 LOW phone: the navigator and leaving the world both end the zoom", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await page.setViewportSize(PHONE);
    const normal = await openAtNewestZone(page, "LOW");
    await findMine(page);
    await expectZoom(page, normal, NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
    await page.getByRole("button", { name: NEW_YEAR_E2E_NAV_UP }).click();
    await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(NEW_YEAR_E2E_FIND_MY_EDGE_ZONE - 1));
    await expectZoom(page, normal, 1, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);

    await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
    await expectZoom(page, normal, NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM, E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
    await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL, exact: true }).click();
    await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
    await expect(page.locator(SCENE)).toHaveAttribute("data-sky-zoom", "out");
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
      const normal = await openAtNewestZone(page, size.tier);
      await shoot(page, testInfo, `find-my-${size.name}-before`);
      await findMine(page);
      await expectFoundAndMarked(page);
      await expectZoom(page, normal, NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM);
      await shoot(page, testInfo, `find-my-${size.name}-found`);
    });
  }
});
