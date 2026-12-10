import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { NEW_YEAR_E2E_CREATIONS_PATH, newYearE2eItemId } from "./fixtures/newYearFixtures";
import { E2E_NEW_YEAR_ALL_ZONES } from "./fixtures/newYearStarFixtures";
import {
  NEW_YEAR_E2E_FIND_MY_FOUND_TEXT,
  NEW_YEAR_E2E_FIND_MY_SLOT,
  NEW_YEAR_E2E_FIND_MY_ZONE,
  NEW_YEAR_E2E_VISIT_LABEL,
} from "./fixtures/newYearStarInspectFixtures";
import { E2E_NEW_YEAR_START_CREATE_LABEL } from "./fixtures/newYearCustomizerFixtures";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { routeNewYearSky, waitForNewYearEvent } from "./helpers/newYear";
import { readStarProjection, seedStarOwnership } from "./helpers/newYearStarInspect";
import { E2E_PINNED_TIER_URL, installSceneProbe } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/*
 * MFW-145 (backlog 17.20): a returning visitor opens the customize bar, presses the secondary "ดูท้องฟ้า" action and lands in the shared
 * sky without creating anything; Find My then brings the own star into view. Polls DOM / probe values only.
 */

const SCENE = "[data-new-year-scene]";
const STATUS = '[data-testid="find-my-status"]';
const PHONE = { width: 390, height: 844 } as const;
const MIN_TOUCH_TARGET_PX = 44;
/** The 6-zone sky loaded twice (initial visit + reload) on SwiftShader. */
const TEST_TIMEOUT_MS = 180_000;

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE });

  test("SV1 reload → ดูท้องฟ้า → Find My: the own star in zone 2 is in view, nothing was created", async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const ownId = newYearE2eItemId(NEW_YEAR_E2E_FIND_MY_ZONE, NEW_YEAR_E2E_FIND_MY_SLOT);
    await installSceneProbe(page);
    await forceTier(page, 2, 2);
    await seedStarOwnership(page, ownId, NEW_YEAR_E2E_FIND_MY_ZONE);
    await routeNewYearSky(page, { zoneCount: 6, fullZoneIds: E2E_NEW_YEAR_ALL_ZONES });
    await page.goto(E2E_PINNED_TIER_URL);
    await waitForNewYearEvent(page);

    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === NEW_YEAR_E2E_CREATIONS_PATH) posts.push(req.url());
    });

    await page.reload();
    await waitForNewYearEvent(page);
    const root = page.locator("[data-flow-state]");
    await expect(root).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
    await expect(page.locator(`${SCENE}[data-sky-zone-count="6"]`)).toBeVisible();

    await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL }).click();
    await expect(root).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
    // exact: the close label "กลับไปดูท้องฟ้า" contains "ดูท้องฟ้า".
    const visit = page.getByRole("button", { name: NEW_YEAR_E2E_VISIT_LABEL, exact: true });
    await expect(visit).toBeVisible();
    const box = await visit.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(PHONE.height);
    await shoot(page, testInfo, "visit-customizer-phone");

    await visit.click();
    await expect(root).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
    await expect(root).toHaveAttribute("data-ritual-phase", "IDLE");
    await expect(page.getByTestId("customizer-panel")).toHaveCount(0);

    await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
    await expect(page.locator(STATUS)).toHaveAttribute("data-find-my-status", "found");
    await expect(page.locator(STATUS)).toHaveText(NEW_YEAR_E2E_FIND_MY_FOUND_TEXT);
    await expect(page.locator(SCENE)).toHaveAttribute("data-sky-current-zone", String(NEW_YEAR_E2E_FIND_MY_ZONE));

    await expect
      .poll(async () => {
        const p = await readStarProjection(page, ownId);
        return p === null ? null : { inView: p.inView, hit: p.hit };
      })
      .toEqual({ inView: true, hit: true });
    await shoot(page, testInfo, "visit-found-phone");

    expect(posts).toEqual([]);
  });
});
