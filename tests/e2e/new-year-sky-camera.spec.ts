import { expect, test, type Page } from "@playwright/test";
import { E2E_WORLD_ROTATE_BUTTON_NAME, readCamera, type CameraReading } from "./helpers/cameraProbe";
import {
  NEW_YEAR_E2E_SKY_MAX_STROKES,
  NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH,
  NEW_YEAR_E2E_SKY_PAN_STROKE_PX,
  NEW_YEAR_E2E_SKY_PAN_STROKES,
  NEW_YEAR_E2E_SKY_STROKE_PX,
  openNewYearSky,
  skyStroke,
} from "./helpers/newYearSkyCamera";
import { waitForCameraRest } from "./helpers/sceneProbe";

/**
 * MFW-137 (backlog 17.12): the sky camera on the 6-zone fixture. A vertical drag travels up through the zones and changes the
 * current zone (only the zones b±2 are fetched), a horizontal drag pans within the zone width, and there is no rotate button.
 * Runs in the `new-year` Playwright project. Every check polls an attribute or the probe (SwiftShader is slow).
 */
const ZONE_COUNT = 6;
const PAN_TOLERANCE = 1e-6;
const SCENE = "[data-new-year-scene]";

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function cameraNow(page: Page): Promise<CameraReading> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!;
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("NSC1 a vertical drag moves the current zone up one and fetches only the zones b±2", async ({ page }) => {
    const routes = await openNewYearSky(page, { zoneCount: ZONE_COUNT, tier: "LOW" });
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-reduced-motion", "true");
    await expect(scene).toHaveAttribute("data-sky-current-zone", "6");
    await expect.poll(() => [4, 5, 6].every((z) => routes.requestedZones.includes(z))).toBe(true);
    const before = await cameraNow(page);
    let strokes = 0;
    while ((await scene.getAttribute("data-sky-current-zone")) !== "5" && strokes < NEW_YEAR_E2E_SKY_MAX_STROKES) {
      await skyStroke(page, 0, NEW_YEAR_E2E_SKY_STROKE_PX);
      strokes += 1;
      await twoFrames(page); // the zone report runs in the next frame
      await twoFrames(page);
    }
    await expect(scene).toHaveAttribute("data-sky-current-zone", "5");
    await expect.poll(() => [...new Set(routes.requestedZones)].sort((a, b) => a - b)).toEqual([3, 4, 5, 6]);
    expect((await cameraNow(page)).y).toBeGreaterThan(before.y);
  });

  test("NSC2 a horizontal drag pans to the side of the zone and no further; the zone and the height are kept", async ({ page }) => {
    await openNewYearSky(page, { zoneCount: ZONE_COUNT, tier: "LOW" });
    const scene = page.locator(SCENE);
    const before = await cameraNow(page);
    for (let i = 0; i < NEW_YEAR_E2E_SKY_PAN_STROKES; i++) {
      await skyStroke(page, NEW_YEAR_E2E_SKY_PAN_STROKE_PX, 0);
      await twoFrames(page);
    }
    await expect.poll(async () => (await cameraNow(page)).x).toBeCloseTo(-NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH, 6);
    const left = await cameraNow(page);
    expect(Math.abs(left.x + NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH)).toBeLessThanOrEqual(PAN_TOLERANCE);
    expect(Math.abs(left.y - before.y)).toBeLessThanOrEqual(PAN_TOLERANCE);
    await expect(scene).toHaveAttribute("data-sky-current-zone", "6");
    for (let i = 0; i < NEW_YEAR_E2E_SKY_PAN_STROKES; i++) {
      await skyStroke(page, -NEW_YEAR_E2E_SKY_PAN_STROKE_PX, 0);
      await twoFrames(page);
    }
    await expect.poll(async () => (await cameraNow(page)).x).toBeCloseTo(NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH, 6);
    const right = await cameraNow(page);
    expect(Math.abs(right.x - NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH)).toBeLessThanOrEqual(PAN_TOLERANCE);
    expect(Math.abs(right.y - before.y)).toBeLessThanOrEqual(PAN_TOLERANCE);
    await expect(scene).toHaveAttribute("data-sky-current-zone", "6");
  });
});

test("NSC3 there is no rotate button in the sky world", async ({ page }) => {
  await openNewYearSky(page, { zoneCount: ZONE_COUNT, tier: "LOW" });
  await expect(page.getByRole("button", { name: E2E_WORLD_ROTATE_BUTTON_NAME })).toHaveCount(0);
});

test("NSC4 with motion on, a vertical drag still travels up and the camera comes to rest", async ({ page }) => {
  await openNewYearSky(page, { zoneCount: ZONE_COUNT, tier: "LOW" });
  await waitForCameraRest(page);
  const before = await cameraNow(page);
  await skyStroke(page, 0, NEW_YEAR_E2E_SKY_STROKE_PX);
  await waitForCameraRest(page);
  expect((await cameraNow(page)).y).toBeGreaterThan(before.y);
});
