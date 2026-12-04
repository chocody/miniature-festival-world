import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import { CHRISTMAS_E2E_PROP_TRIANGLES, CHRISTMAS_E2E_VILLAGE_NAMES } from "./fixtures/christmasVillageFixtures";
import { openChristmasTree } from "./helpers/christmas";
import { installSceneProbe, readRenderInfo, sceneHasObject, sceneObjectVisible } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/** MFW-105: the winter village around the plaza with the owner's snowman and gift pile (backlog 16.19). */
const SCENE = "[data-christmas-scene]";
const BANDS = 12;
const TIERS = { HIGH: [8, 8], LOW: [2, 2] } as const;
const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
/** Test-only: the prop GLBs load after the tier is decided; SwiftShader CI is slow. */
const PROPS_TIMEOUT_MS = 20_000;

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function openVillage(
  page: Page,
  size: { width: number; height: number },
  tier: keyof typeof TIERS,
  preset: "DAY" | "NIGHT",
): Promise<void> {
  await page.setViewportSize({ width: size.width, height: size.height });
  await installSceneProbe(page);
  await forceTier(page, TIERS[tier][0], TIERS[tier][1]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  await openChristmasTree(page, BANDS);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-quality-tier", tier);
  await expect(scene).toHaveAttribute("data-light-preset", preset);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.root), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.snowmen), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.giftPile), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}

/** Triangles (index count / 3) of the first scene object with this name, or null. */
function readTriangles(page: Page, name: string): Promise<number | null> {
  return page.evaluate((target) => {
    type Obj = { name: string; geometry?: { index?: { count: number } | null } };
    const probe = (window as unknown as { __mfwProbe?: { scene: { traverse(v: (o: Obj) => void): void } | null } }).__mfwProbe;
    let out: number | null = null;
    probe?.scene?.traverse((o) => {
      if (out === null && o.name === target && o.geometry?.index) out = o.geometry.index.count / 3;
    });
    return out;
  }, name);
}

for (const preset of ["DAY", "NIGHT"] as const) {
  for (const size of SIZES) {
    test(`CV1 screenshot HIGH ${preset} ${size.name}`, async ({ page }, testInfo) => {
      await openVillage(page, size, "HIGH", preset);
      expect(await sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.houseShells)).toBe(true);
      await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
      await twoFrames(page);
      const file = `christmas-village-${preset}-${size.name}.png`.toLowerCase();
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    });
  }
}

test("CV2 LOW: houses, no villagers, the low prop models", async ({ page }) => {
  await openVillage(page, SIZES[0], "LOW", "DAY");
  expect(await sceneHasObject(page, CHRISTMAS_E2E_VILLAGE_NAMES.houseShells)).toBe(true);
  expect(await sceneHasObject(page, CHRISTMAS_E2E_VILLAGE_NAMES.villagerBodies)).toBe(false);
  await expect.poll(() => readTriangles(page, CHRISTMAS_E2E_VILLAGE_NAMES.snowmen)).toBe(CHRISTMAS_E2E_PROP_TRIANGLES.snowman_01.low);
  await expect.poll(() => readTriangles(page, CHRISTMAS_E2E_VILLAGE_NAMES.giftPile)).toBe(CHRISTMAS_E2E_PROP_TRIANGLES.gift_pile_01.low);
});

test("CV3 HIGH: villagers and the medium prop models", async ({ page }) => {
  await openVillage(page, SIZES[0], "HIGH", "DAY");
  expect(await sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.villagerBodies)).toBe(true);
  await expect.poll(() => readTriangles(page, CHRISTMAS_E2E_VILLAGE_NAMES.snowmen)).toBe(CHRISTMAS_E2E_PROP_TRIANGLES.snowman_01.medium);
  await expect
    .poll(() => readTriangles(page, CHRISTMAS_E2E_VILLAGE_NAMES.giftPile))
    .toBe(CHRISTMAS_E2E_PROP_TRIANGLES.gift_pile_01.medium);
});
