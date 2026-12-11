import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { CHRISTMAS_E2E_EFFECT_NAMES, CHRISTMAS_E2E_VILLAGE_GIMMICKS } from "./fixtures/christmasVillageTapFixtures";
import { E2E_NEW_YEAR_PLAZA_FX_NAMES, E2E_NEW_YEAR_SKY_PLANE_Z } from "./fixtures/newYearPlazaFxFixtures";
import { locateVillageTargetsIn, type VillageTargets } from "./helpers/christmasVillageTaps";
import { openNewYearPlaza } from "./helpers/newYearScene";
import { sceneObjectVisible } from "./helpers/sceneProbe";

/**
 * MFW-166 (backlog 17-31; owner 2026-12-11: "กดอะไรก็ไม่ได้"): house, pine, lamp and empty-ground taps in the New Year village
 * react like the Christmas village (the same gimmick names and effect meshes). Runs in the `new-year` Playwright project.
 */
const SCENE = "[data-new-year-scene]";
const NEW_YEAR_VILLAGE = {
  canvasSelector: `${SCENE} canvas`,
  groundName: E2E_NEW_YEAR_PLAZA_FX_NAMES.groundTap,
  deferPrefixes: [E2E_NEW_YEAR_PLAZA_FX_NAMES.launchpadTapPrefix, E2E_NEW_YEAR_PLAZA_FX_NAMES.sculptureTap],
  groundMinZ: E2E_NEW_YEAR_SKY_PLANE_Z,
} as const;

type Kind = keyof VillageTargets;

async function gimmickCount(page: Page): Promise<number> {
  const raw = await page.locator(SCENE).getAttribute("data-gimmick-count");
  return raw === null ? 0 : Number(raw);
}

async function tapAndExpect(page: Page, kind: Kind, gimmick: string, touch: boolean): Promise<void> {
  let point: VillageTargets[Kind] = null;
  await expect
    .poll(async () => {
      point = (await locateVillageTargetsIn(page, NEW_YEAR_VILLAGE))[kind];
      return point === null ? `no ${kind} target` : "found";
    })
    .toBe("found");
  const before = await gimmickCount(page);
  const at = point as unknown as { x: number; y: number };
  if (touch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-last-gimmick", gimmick);
  await expect(scene).toHaveAttribute("data-gimmick-count", String(before + 1));
}

async function shoot(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}

/*
 * At the 390 × 844 phone framing every house sits off the canvas or under the landing panel (the village wraps the plaza wider than
 * the screen); turning the village is MFW-167. So the phone taps a lamp and the ground, the desktop taps all four kinds.
 */
test("NYVT1 HIGH desktop: house, pine, lamp and ground taps record their reaction and draw the effect (screenshot)", async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNewYearPlaza(page, { zoneCount: 1, tier: "HIGH" });
  await tapAndExpect(page, "house", CHRISTMAS_E2E_VILLAGE_GIMMICKS.house, false);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.windowGlows)).toBe(true);
  await tapAndExpect(page, "tree", CHRISTMAS_E2E_VILLAGE_GIMMICKS.tree, false);
  await tapAndExpect(page, "lamp", CHRISTMAS_E2E_VILLAGE_GIMMICKS.lamp, false);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.lampGlows)).toBe(true);
  await tapAndExpect(page, "ground", CHRISTMAS_E2E_VILLAGE_GIMMICKS.ground, false);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.fireworks)).toBe(true);
  await shoot(page, testInfo, "new-year-village-taps-desktop.png");
  expect(pageErrors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("NYVT2 HIGH phone: a lamp tap glows and an empty-ground tap launches a firework (screenshot)", async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await openNewYearPlaza(page, { zoneCount: 1, tier: "HIGH" });
    await tapAndExpect(page, "lamp", CHRISTMAS_E2E_VILLAGE_GIMMICKS.lamp, true);
    await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.lampGlows)).toBe(true);
    await tapAndExpect(page, "ground", CHRISTMAS_E2E_VILLAGE_GIMMICKS.ground, true);
    await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.fireworks)).toBe(true);
    await shoot(page, testInfo, "new-year-village-taps-phone.png");
    expect(pageErrors).toEqual([]);
  });
});
