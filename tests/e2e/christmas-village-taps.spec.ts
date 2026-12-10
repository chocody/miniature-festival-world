import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_EFFECT_NAMES, CHRISTMAS_E2E_VILLAGE_GIMMICKS } from "./fixtures/christmasVillageTapFixtures";
import { locateVillageTargets, openVillageTaps, twoFrames, type VillageTargets } from "./helpers/christmasVillageTaps";
import { sceneObjectVisible } from "./helpers/sceneProbe";

/** MFW-114 (backlog 16-28): house, pine, lamp and empty-ground taps on the Christmas plaza reuse the pooled reactions. */
const SCENE = "[data-christmas-scene]";
/** HIGH tree of 12 bands on SwiftShader. */
const TEST_TIMEOUT_MS = 180_000;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Asia/Bangkok" });

type Kind = keyof VillageTargets;

function watchErrors(page: Page): { readonly pageErrors: string[]; readonly consoleErrors: string[] } {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  return { pageErrors, consoleErrors };
}

async function gimmickCount(page: Page): Promise<number> {
  const raw = await page.locator(SCENE).getAttribute("data-gimmick-count");
  return raw === null ? 0 : Number(raw);
}

/** Locates `kind` (polled: the plaza can still be settling), taps it and waits for the recorded gimmick and the count + 1. */
async function tapAndExpect(page: Page, kind: Kind, gimmick: string): Promise<void> {
  let point: VillageTargets[Kind] = null;
  await expect
    .poll(async () => {
      point = (await locateVillageTargets(page))[kind];
      return point === null ? `no ${kind} target` : "found";
    })
    .toBe("found");
  const before = await gimmickCount(page);
  const at = point as unknown as { x: number; y: number };
  await page.touchscreen.tap(at.x, at.y);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-last-gimmick", gimmick);
  await expect(scene).toHaveAttribute("data-gimmick-count", String(before + 1));
}

test("VT1 HIGH DAY: house, pine, lamp and ground taps record their reaction and draw the effect", async ({ page }) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const errors = watchErrors(page);
  await openVillageTaps(page, "DAY");
  await tapAndExpect(page, "house", CHRISTMAS_E2E_VILLAGE_GIMMICKS.house);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.windowGlows)).toBe(true);
  await tapAndExpect(page, "tree", CHRISTMAS_E2E_VILLAGE_GIMMICKS.tree);
  await tapAndExpect(page, "lamp", CHRISTMAS_E2E_VILLAGE_GIMMICKS.lamp);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.lampGlows)).toBe(true);
  await tapAndExpect(page, "ground", CHRISTMAS_E2E_VILLAGE_GIMMICKS.ground);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.fireworks)).toBe(true);
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

for (const preset of ["DAY", "NIGHT"] as const) {
  test(`VT2 screenshot ${preset}: lit house and lamp on the plaza (phone)`, async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openVillageTaps(page, preset);
    await tapAndExpect(page, "house", CHRISTMAS_E2E_VILLAGE_GIMMICKS.house);
    await tapAndExpect(page, "lamp", CHRISTMAS_E2E_VILLAGE_GIMMICKS.lamp);
    await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
    await twoFrames(page);
    const file = `christmas-village-taps-${preset.toLowerCase()}-phone.png`;
    const path = testInfo.outputPath(file);
    await page.screenshot({ path });
    await testInfo.attach(file, { path, contentType: "image/png" });
  });
}

test("VT3 reduced motion: the section reports it and a house tap still records house-lights", async ({ page }) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openVillageTaps(page, "DAY");
  await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "true");
  await tapAndExpect(page, "house", CHRISTMAS_E2E_VILLAGE_GIMMICKS.house);
});

test("VT4 MFW-164: no sky launch switch; a ground tap launches the snow firework even with a sky-lantern choice left from Loy Krathong", async ({
  page,
}, testInfo) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  await page.addInitScript(() => {
    try {
      localStorage.setItem("mfw:skyLaunchChoice:v1", "skyLantern"); // = SKY_LAUNCH_CHOICE_STORAGE_KEY
    } catch {}
  });
  await openVillageTaps(page, "NIGHT");
  await expect(page.getByTestId("sky-launch-switch")).toHaveCount(0);
  await tapAndExpect(page, "ground", "firework");
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_EFFECT_NAMES.fireworks)).toBe(true);
  await page.waitForTimeout(1_900); // = shellRiseMs 750 + about half the 2 s burst: the flakes are drifting down
  await twoFrames(page);
  const path = testInfo.outputPath("snow-firework.png");
  await page.screenshot({ path });
  await testInfo.attach("snow-firework.png", { path, contentType: "image/png" });
});
