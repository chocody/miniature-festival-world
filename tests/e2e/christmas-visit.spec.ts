import { expect, test, type Page, type TestInfo } from "@playwright/test";
import {
  CHRISTMAS_E2E_FIND_MY_BAND,
  CHRISTMAS_E2E_FIND_MY_FOUND_TEXT,
  CHRISTMAS_E2E_FIND_MY_SIBLING_ID,
} from "./fixtures/christmasFindMyFixtures";
import { CHRISTMAS_E2E_CREATIONS_PATH } from "./fixtures/christmasFixtures";
import { E2E_CHRISTMAS_START_CREATE_LABEL, E2E_CHRISTMAS_VISIT_LABEL } from "./fixtures/landingFixtures";
import { waitForChristmasEvent } from "./helpers/christmas";
import { openChristmasTreeForFindMy, readOrnamentProjection } from "./helpers/christmasFindMy";
import { seededCreationId } from "./helpers/christmasNavigator";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { installSceneProbe } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";

/*
 * MFW-113 (backlog 16.27): a returning visitor opens the customize bar, presses the secondary "ดูต้นไม้" action and lands in the shared
 * world without creating anything; Find My then brings the own ornament into view. Polls DOM / probe values only.
 */

const SCENE = "[data-christmas-scene]";
const STATUS = '[data-testid="find-my-status"]';
const PHONE = { width: 390, height: 844 } as const;
const MIN_TOUCH_TARGET_PX = 44;
/** 12-band tree loaded twice (initial visit + reload) on SwiftShader. */
const TEST_TIMEOUT_MS = 180_000;

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE });

  test("VT1 reload → ดูต้นไม้ → Find My: the own ornament in band 2 is in view, nothing was created", async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await installSceneProbe(page);
    await forceTier(page, 2, 2);
    await openChristmasTreeForFindMy(page);

    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === CHRISTMAS_E2E_CREATIONS_PATH) posts.push(req.url());
    });

    await page.reload();
    await waitForChristmasEvent(page);
    const root = page.locator("[data-flow-state]");
    await expect(root).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
    await expect(page.locator(`${SCENE}[data-tree-band-count="12"]`)).toBeVisible();

    await page.getByRole("button", { name: E2E_CHRISTMAS_START_CREATE_LABEL }).click();
    await expect(root).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
    const visit = page.getByRole("button", { name: E2E_CHRISTMAS_VISIT_LABEL });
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
    await expect(page.locator(STATUS)).toHaveText(CHRISTMAS_E2E_FIND_MY_FOUND_TEXT);
    await expect(page.locator(SCENE)).toHaveAttribute("data-tree-current-band", String(CHRISTMAS_E2E_FIND_MY_BAND));

    const ownId = seededCreationId(CHRISTMAS_E2E_FIND_MY_BAND);
    await expect
      .poll(async () => {
        const p = await readOrnamentProjection(page, ownId, CHRISTMAS_E2E_FIND_MY_SIBLING_ID);
        return p === null ? null : { inView: p.inView, facing: p.facing, hit: p.hit };
      })
      .toEqual({ inView: true, facing: true, hit: true });
    await shoot(page, testInfo, "visit-found-phone");

    expect(posts).toEqual([]);
  });
});
