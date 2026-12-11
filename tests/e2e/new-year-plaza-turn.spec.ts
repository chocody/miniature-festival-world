import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_NEW_YEAR_PLAZA_FX_NAMES, E2E_NEW_YEAR_SKY_PLANE_Z } from "./fixtures/newYearPlazaFxFixtures";
import { E2E_NEW_YEAR_PLAZA_TURN_GROUP_NAME } from "./fixtures/newYearPlazaTurnFixtures";
import { locateVillageTargetsIn, twoFrames } from "./helpers/christmasVillageTaps";
import { openNewYearPlaza } from "./helpers/newYearScene";

/**
 * MFW-167 (backlog 17-32; owner 2026-12-11: "หมุนไม่ได้"): a sideways drag that starts on the plaza turns the village like a
 * turntable, with the Christmas orbit's coast; a drag in the sky never turns it. Runs in the `new-year` Playwright project. Every
 * check polls the scene probe; nothing waits for an animation by time.
 */
const SCENE = "[data-new-year-scene]";
const NEW_YEAR_VILLAGE = {
  canvasSelector: `${SCENE} canvas`,
  groundName: E2E_NEW_YEAR_PLAZA_FX_NAMES.groundTap,
  deferPrefixes: [E2E_NEW_YEAR_PLAZA_FX_NAMES.launchpadTapPrefix, E2E_NEW_YEAR_PLAZA_FX_NAMES.sculptureTap],
  groundMinZ: E2E_NEW_YEAR_SKY_PLANE_Z,
} as const;
/** Test-only: the drag (CSS px) and its mouse steps (fast enough to coast on release). */
const DRAG = { dx: 160, steps: 8 } as const;
/** Test-only: the sky drag starts this far down the canvas (above the horizon at every framing here). */
const SKY_START_FRACTION = 0.12;

interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: { name: string; rotation?: { y: number } }) => void): void } | null;
    camera: { position: { x: number } } | null;
  };
}

/** The plaza turn group's rotation about Y (radians), or null when it is not in the scene. */
async function turnRotation(page: Page): Promise<number | null> {
  return page.evaluate((name) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    let y: number | null = null;
    scene.traverse((o) => {
      if (o.name === name && o.rotation) y = o.rotation.y;
    });
    return y;
  }, E2E_NEW_YEAR_PLAZA_TURN_GROUP_NAME);
}

async function cameraX(page: Page): Promise<number | null> {
  return page.evaluate(() => (window as unknown as ProbeWindow).__mfwProbe?.camera?.position.x ?? null);
}

async function groundPoint(page: Page): Promise<{ x: number; y: number }> {
  let point: { x: number; y: number } | null = null;
  await expect
    .poll(async () => {
      point = (await locateVillageTargetsIn(page, NEW_YEAR_VILLAGE)).ground;
      return point === null ? "no ground point" : "found";
    })
    .toBe("found");
  return point as unknown as { x: number; y: number };
}

/** A quick sideways mouse drag from `from`, released right after the last move (a flick). */
async function flick(page: Page, from: { x: number; y: number }, dx: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y, { steps: DRAG.steps });
  await page.mouse.up();
}

async function shoot(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

for (const viewport of [
  { name: "phone", width: 390, height: 844, coasts: true },
  { name: "desktop", width: 1440, height: 900, coasts: false },
] as const) {
  test(`NYPT1 ${viewport.name}: a sideways drag on the ground turns the plaza (and coasts on); the sky camera does not pan (screenshot)`, async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openNewYearPlaza(page, { zoneCount: 1, tier: "HIGH" });
    expect(await turnRotation(page)).toBe(0);
    const x0 = await cameraX(page);
    const start = await groundPoint(page);
    await flick(page, start, DRAG.dx);
    await expect.poll(() => turnRotation(page)).toBeGreaterThan(0);
    const released = (await turnRotation(page))!;
    // The release coasts on (default motion), in the drag direction. Phone only: at 1440 × 900 SwiftShader is slow enough that the
    // up lands past CAMERA_PAN_RELEASE_IDLE_MS after the last move, which by design never coasts (the finger had stopped).
    if (viewport.coasts) await expect.poll(() => turnRotation(page)).toBeGreaterThan(released);
    else expect(released).toBeGreaterThan(0);
    expect(await cameraX(page)).toBe(x0);
    await shoot(page, testInfo, `new-year-plaza-turn-${viewport.name}.png`);
    expect(pageErrors).toEqual([]);
  });
}

test("NYPT2 a drag that starts in the sky never turns the plaza", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 1, tier: "HIGH" });
  const box = (await page.locator(`${SCENE} canvas`).boundingBox())!;
  await flick(page, { x: box.x + box.width / 2 - DRAG.dx / 2, y: box.y + box.height * SKY_START_FRACTION }, DRAG.dx);
  await expect(page.locator(SCENE)).toHaveAttribute("data-scene-input", "PAN_END");
  await twoFrames(page);
  expect(await turnRotation(page)).toBe(0);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("NYPT3 the release stops the plaza where the finger left it (no coast)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openNewYearPlaza(page, { zoneCount: 1, tier: "HIGH" });
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "true");
    const start = await groundPoint(page);
    await flick(page, start, DRAG.dx);
    await expect.poll(() => turnRotation(page)).toBeGreaterThan(0);
    const released = await turnRotation(page);
    await twoFrames(page);
    await twoFrames(page);
    expect(await turnRotation(page)).toBe(released);
  });
});
