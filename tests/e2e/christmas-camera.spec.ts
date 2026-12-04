import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_BAND_COUNT } from "./fixtures/christmasFixtures";
import { openChristmasTree } from "./helpers/christmas";
import {
  CHRISTMAS_E2E_DRAG_STROKE_PX,
  CHRISTMAS_E2E_MAX_STROKES,
  CHRISTMAS_E2E_ROTATE_STEP_RAD,
  CHRISTMAS_E2E_STROKE_SETTLE_MS,
  readTreeYaw,
} from "./helpers/christmasCamera";
import { E2E_WORLD_ROTATE_BUTTON_NAME, readCamera, type CameraReading } from "./helpers/cameraProbe";
import { installSceneProbe, waitForCameraRest } from "./helpers/sceneProbe";

/**
 * MFW-103 (backlog 16.17): on the 12-band fixture a horizontal drag orbits the trunk, a vertical drag travels along it and changes
 * the current band (only the nearby bands are fetched), and the rotate button steps the yaw.
 */
const SCENE = "[data-christmas-scene]";
/** Test only: mouse-move steps per stroke. */
const STROKE_STEPS = 8;
const YAW_MOVED_EPSILON = 1e-3;
const CAMERA_KEPT_EPSILON = 1e-6;
const YAW_TOLERANCE = 1e-3;

const wrap = (a: number) => {
  const turn = 2 * Math.PI;
  let r = a % turn;
  if (r <= -Math.PI) r += turn;
  else if (r > Math.PI) r -= turn;
  return r;
};

async function canvasCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator(`${SCENE} canvas`).boundingBox();
  if (!box) throw new Error("no canvas");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function stroke(page: Page, dx: number, dy: number, settleMs = 0): Promise<void> {
  const c = await canvasCentre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + dx, c.y + dy, { steps: STROKE_STEPS });
  if (settleMs > 0) await page.waitForTimeout(settleMs);
  await page.mouse.up();
}

async function cameraNow(page: Page): Promise<CameraReading> {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!;
}

test.beforeEach(async ({ page }) => {
  await installSceneProbe(page);
});

test("CT1 a horizontal drag orbits the trunk: the yaw turns, height and radius are kept, the band stays", async ({ page }) => {
  await openChristmasTree(page, CHRISTMAS_E2E_BAND_COUNT);
  await waitForCameraRest(page);
  const before = await cameraNow(page);
  const yaw0 = Math.atan2(before.x, before.z);
  await stroke(page, CHRISTMAS_E2E_DRAG_STROKE_PX, 0, CHRISTMAS_E2E_STROKE_SETTLE_MS);
  await waitForCameraRest(page);
  const after = await cameraNow(page);
  expect(Math.atan2(after.x, after.z)).toBeLessThan(yaw0 - YAW_MOVED_EPSILON);
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(CAMERA_KEPT_EPSILON);
  expect(Math.abs(Math.hypot(after.x, after.z) - Math.hypot(before.x, before.z))).toBeLessThanOrEqual(CAMERA_KEPT_EPSILON);
  await expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(CHRISTMAS_E2E_BAND_COUNT));
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("CT2 a vertical drag moves the current band up one and fetches only the nearby bands", async ({ page }) => {
    const routes = await openChristmasTree(page, CHRISTMAS_E2E_BAND_COUNT);
    const scene = page.locator(SCENE);
    await expect(scene).toHaveAttribute("data-reduced-motion", "true");
    await expect
      .poll(() => [10, 11, 12].every((b) => routes.requestedBands.includes(b)))
      .toBe(true);
    const before = await cameraNow(page);
    let strokes = 0;
    while ((await scene.getAttribute("data-tree-current-band")) !== "11" && strokes < CHRISTMAS_E2E_MAX_STROKES) {
      await stroke(page, 0, CHRISTMAS_E2E_DRAG_STROKE_PX);
      strokes += 1;
      await twoFrames(page); // the band report runs in the next frame
    }
    await expect(scene).toHaveAttribute("data-tree-current-band", "11");
    await expect.poll(() => [...new Set(routes.requestedBands)].sort((a, b) => a - b)).toEqual([9, 10, 11, 12]);
    expect(routes.requestedBands.every((b) => b >= 9)).toBe(true);
    const after = await cameraNow(page);
    expect(after.y).toBeGreaterThan(before.y);
  });

  test("CT3 the rotate button steps the yaw by one step", async ({ page }) => {
    await openChristmasTree(page, CHRISTMAS_E2E_BAND_COUNT);
    await expect.poll(async () => (await readTreeYaw(page)) !== null).toBe(true);
    const yaw0 = (await readTreeYaw(page))!;
    await page.getByRole("button", { name: E2E_WORLD_ROTATE_BUTTON_NAME }).click();
    const target = wrap(yaw0 + CHRISTMAS_E2E_ROTATE_STEP_RAD);
    await expect
      .poll(async () => Math.abs(wrap(((await readTreeYaw(page)) ?? Number.NaN) - target)) <= YAW_TOLERANCE)
      .toBe(true);
  });
});
