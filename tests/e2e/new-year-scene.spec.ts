import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_RIVER_CHUNK_MARKER, CHRISTMAS_E2E_SCENE_CANVAS_LABEL } from "./fixtures/christmasFixtures";
import { E2E_NEW_YEAR_SCENE_CANVAS_LABEL, E2E_NEW_YEAR_START_CREATE_LABEL } from "./fixtures/newYearCustomizerFixtures";
import {
  E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS,
  E2E_NEW_YEAR_SCENE_BACKGROUND_RGB,
  E2E_NEW_YEAR_SCENE_OBJECT_NAMES,
} from "./fixtures/newYearSceneFixtures";
import { E2E_MAX_SHADER_PROGRAMS } from "./fixtures/perfAudit";
import { openNewYearPlaza } from "./helpers/newYearScene";
import { readProgramCount, readRenderInfo, sceneHasObject } from "./helpers/sceneProbe";

/**
 * MFW-135 (backlog 17.10): the New Year scene shell — the snow-free night plaza, the clay "2027" (in the sky since MFW-163) and the sky backdrop.
 * Runs in the `new-year` Playwright project. Every check polls an attribute or the probe (SwiftShader is slow).
 */
const SIZES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "1440x900", width: 1440, height: 900 },
] as const;
const TIERS = ["HIGH", "LOW"] as const;
const scene = (page: Page) => page.locator("[data-new-year-scene]");
const root = (page: Page) => page.locator("[data-flow-state]");
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test("NYP1 the New Year scene chunk loads without the river or Christmas chunk", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text().catch(() => ""));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  await expect(page.locator("canvas")).toHaveCount(1);
  const bodies = await Promise.all(scripts);
  expect(bodies.some((b) => b.includes(E2E_NEW_YEAR_SCENE_CANVAS_LABEL))).toBe(true);
  expect(bodies.filter((b) => b.includes(CHRISTMAS_E2E_RIVER_CHUNK_MARKER))).toHaveLength(0);
  expect(bodies.filter((b) => b.includes(CHRISTMAS_E2E_SCENE_CANVAS_LABEL))).toHaveLength(0);
});

test("NYP2 the night plaza, the 2027 and the sky are in the scene; the create flow cuts to the hero pose and back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openNewYearPlaza(page, { zoneCount: 6, tier: "HIGH" });
  for (const name of Object.values(E2E_NEW_YEAR_SCENE_OBJECT_NAMES)) {
    expect(await sceneHasObject(page, name), name).toBe(true);
  }
  await expect(scene(page)).toHaveAttribute("data-light-preset", "NIGHT");
  await expect(scene(page)).toHaveAttribute("data-camera-pose", "SHELL");
  await expect(scene(page)).toHaveAttribute("data-sky-window", "4-6");
  expect(await scene(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(E2E_NEW_YEAR_SCENE_BACKGROUND_RGB);
  await expect(page.locator('[data-testid="day-night-toggle"]')).toHaveCount(0);

  await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL, exact: true }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
  await expect(scene(page)).toHaveAttribute("data-camera-pose", "HERO");
  await expect.poll(() => sceneHasObject(page, E2E_NEW_YEAR_SCENE_OBJECT_NAMES.sculpture)).toBe(true);
  await page.getByTestId("customizer-close").click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(scene(page)).toHaveAttribute("data-camera-pose", "SHELL");
});

test("NYP3 LOW: draw calls are the same for 1 and 6 zones and within the budget; no extra shader program", async ({ page, context }, testInfo) => {
  test.slow();
  const measure = async (p: Page, zoneCount: number) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await openNewYearPlaza(p, { zoneCount, tier: "LOW" });
    const info = (await readRenderInfo(p))!;
    const programs = (await readProgramCount(p))!;
    return { zoneCount, calls: info.calls, triangles: info.triangles, programs };
  };
  const one = await measure(page, 1);
  const second = await context.newPage();
  const six = await measure(second, 6);
  testInfo.annotations.push({ type: "new-year-low-render", description: JSON.stringify([one, six]) });
  console.log(`NYP3 LOW render info: ${JSON.stringify([one, six])}`);
  expect(six.calls).toBe(one.calls);
  expect(one.calls).toBeLessThanOrEqual(E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS);
  expect(one.programs).toBeLessThanOrEqual(E2E_MAX_SHADER_PROGRAMS);
  expect(six.programs).toBeLessThanOrEqual(E2E_MAX_SHADER_PROGRAMS);
});

for (const tier of TIERS) {
  for (const size of SIZES) {
    test(`NYP4 screenshot ${tier} ${size.name}`, async ({ page }, testInfo) => {
      test.slow();
      await page.setViewportSize({ width: size.width, height: size.height });
      await openNewYearPlaza(page, { zoneCount: 6, tier });
      await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
      await twoFrames(page);
      const file = `new-year-scene-${tier.toLowerCase()}-${size.name}.png`;
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}
