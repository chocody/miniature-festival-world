import { expect, test, type Page, type TestInfo } from "@playwright/test";
import {
  CHRISTMAS_E2E_FIND_MY_BAND,
  CHRISTMAS_E2E_FIND_MY_FOUND_TEXT,
  CHRISTMAS_E2E_FIND_MY_SIBLING_ID,
} from "./fixtures/christmasFindMyFixtures";
import { CHRISTMAS_E2E_INSPECT_DIALOG_TITLE } from "./fixtures/christmasInspectFixtures";
import { CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS } from "./fixtures/christmasOrnamentFixtures";
import { CHRISTMAS_E2E_ROTATE_STEP_RAD, readTreeYaw } from "./helpers/christmasCamera";
import { openChristmasTreeForFindMy, readOrnamentProjection, type OrnamentProjection } from "./helpers/christmasFindMy";
import { seededCreationId } from "./helpers/christmasNavigator";
import { E2E_FIND_MY_BUTTON_NAME, hudButtons } from "./helpers/hud";
import { E2E_KRATHONG_MARK_SCALE, installSceneProbe, listRingAndHaloMeshes } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";
import { E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/*
 * MFW-111 (backlog 16.25): Find My on the 12-band tree. From the newest band, Find My loads band 2, travels up and orbits the shorter
 * way to this device's ornament (slot 195°), which is marked by the existing 1.2x size-up (no ring). Polls DOM / probe values only
 * (SwiftShader is slow); never a fixed wait or a fixed-coordinate tap.
 */

const SCENE = "[data-christmas-scene]";
const NAV = '[data-testid="zone-navigator"]';
const STATUS = '[data-testid="find-my-status"]';
const NEWEST_BAND = 12; // = CHRISTMAS_E2E_BAND_COUNT
const OWN_ID = seededCreationId(CHRISTMAS_E2E_FIND_MY_BAND);
/** The slot angle (195°) wrapped into (−π, π]: the yaw the shorter way reaches from yaw 0. */
const OWN_YAW = Math.atan2(Math.sin((195 * Math.PI) / 180), Math.cos((195 * Math.PI) / 180));
/** Test only: yaw read back through the camera position (float noise). */
const YAW_TOLERANCE = 1e-3;
/** Test only: Float32 instance buffer precision for the mark ratio. */
const SCALE_TOLERANCE = 1e-6;
/** HIGH / LOW profiling hints (deviceMemory, hardwareConcurrency). */
const LOW = { memory: 2, cores: 2 } as const;
const HIGH = { memory: 8, cores: 8 } as const;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
/** 12-band tree plus a ten-band flight on SwiftShader. */
const TEST_TIMEOUT_MS = 180_000;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

async function openAtNewestBand(page: Page, tier: { memory: number; cores: number }, tierName: "LOW" | "HIGH"): Promise<void> {
  await installSceneProbe(page);
  await forceTier(page, tier.memory, tier.cores);
  await openChristmasTreeForFindMy(page);
  await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", tierName);
  await expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(NEWEST_BAND));
}

/** One own entry, so the button goes straight to it (no picker); then the Christmas found status and band 2. */
async function findMine(page: Page): Promise<void> {
  await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
  await expect(page.locator('[data-testid="my-creations-list"]')).toHaveCount(0);
  await expect(page.locator(STATUS)).toHaveAttribute("data-find-my-status", "found");
  await expect(page.locator(STATUS)).toHaveText(CHRISTMAS_E2E_FIND_MY_FOUND_TEXT);
  await expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(CHRISTMAS_E2E_FIND_MY_BAND));
  await expect(page.locator(NAV)).toHaveAttribute("data-zone-id", String(CHRISTMAS_E2E_FIND_MY_BAND));
}

/** The camera ends at the shorter-way yaw and the own ornament is in view, facing the camera, tappable and marked 1.2x. */
async function expectFoundAndMarked(page: Page, timeout?: number): Promise<OrnamentProjection> {
  await expect
    .poll(async () => Math.abs(wrap(((await readTreeYaw(page)) ?? Number.NaN) - OWN_YAW)) <= YAW_TOLERANCE, { timeout })
    .toBe(true);
  let last: OrnamentProjection | null = null;
  await expect
    .poll(
      async () => {
        last = await readOrnamentProjection(page, OWN_ID, CHRISTMAS_E2E_FIND_MY_SIBLING_ID);
        if (last === null) return null;
        return {
          inView: last.inView,
          facing: last.facing,
          hit: last.hit,
          marked: Math.abs(last.scaleRatio - E2E_KRATHONG_MARK_SCALE) <= SCALE_TOLERANCE,
        };
      },
      { timeout },
    )
    .toEqual({ inView: true, facing: true, hit: true, marked: true });
  await expect.poll(() => listRingAndHaloMeshes(page)).toEqual([]);
  // Find My focuses; it never opens the wish bubble or the own popup.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
  return last!;
}

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE });

  test("FM1 LOW phone: Find My cuts to band 2 facing the own ornament, marked 1.2x without rings; day/night and rotate still work", async ({
    page,
  }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openAtNewestBand(page, LOW, "LOW");
    await findMine(page);
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "true");
    await expectFoundAndMarked(page);

    const scene = page.locator(SCENE);
    const preset = await scene.getAttribute("data-light-preset");
    expect(preset).not.toBeNull();
    const hud = hudButtons(page);
    await hud.toggle.click();
    await expect(scene).not.toHaveAttribute("data-light-preset", preset!);

    const yaw0 = (await readTreeYaw(page))!;
    await hud.rotate.click();
    const target = wrap(yaw0 + CHRISTMAS_E2E_ROTATE_STEP_RAD);
    await expect.poll(async () => Math.abs(wrap(((await readTreeYaw(page)) ?? Number.NaN) - target)) <= YAW_TOLERANCE).toBe(true);
  });
});

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference", viewport: PHONE });

  test("FM2 LOW phone: the flight ends at band 2 facing the own ornament, marked 1.2x after the bounce", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openAtNewestBand(page, LOW, "LOW");
    await findMine(page);
    await expect(page.locator(SCENE)).toHaveAttribute("data-reduced-motion", "false");
    await expectFoundAndMarked(page, CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS);
  });
});

test.describe("screenshots", () => {
  test.use({ reducedMotion: "reduce" });

  for (const size of [
    { name: "phone", viewport: PHONE, tier: LOW, tierName: "LOW" },
    { name: "desktop", viewport: DESKTOP, tier: HIGH, tierName: "HIGH" },
  ] as const) {
    test(`FM3 ${size.name}: after Find My (HUD visible)`, async ({ page }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await page.setViewportSize(size.viewport);
      await openAtNewestBand(page, size.tier, size.tierName);
      await shoot(page, testInfo, `find-my-${size.name}-before`);
      await findMine(page);
      await expectFoundAndMarked(page);
      await shoot(page, testInfo, `find-my-${size.name}-found`);
    });
  }
});

test.describe("tap after Find My", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE, hasTouch: true, isMobile: true });

  test("FM4 a real tap on the found ornament opens this device's own popup; nothing was open before", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await openAtNewestBand(page, LOW, "LOW");
    await findMine(page);
    const at = await expectFoundAndMarked(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.touchscreen.tap(at.x, at.y);
    await expect(page.getByRole("dialog", { name: CHRISTMAS_E2E_INSPECT_DIALOG_TITLE })).toBeVisible();
  });
});
