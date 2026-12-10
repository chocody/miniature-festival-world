import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_PRIVATE_WISH_PATH, E2E_PRIVATE_WISH } from "./fixtures/christmasInspectFixtures";
import { NEW_YEAR_E2E_CREATIONS_PATH, NEW_YEAR_E2E_STAR_DESIGNS } from "./fixtures/newYearFixtures";
import {
  NEW_YEAR_E2E_INSPECT_DIALOG_TITLE,
  NEW_YEAR_E2E_REVEAL_LABEL,
  newYearInspectWish,
} from "./fixtures/newYearStarInspectFixtures";
import { mockPrivateWish, readBubbleBox } from "./helpers/christmasOrnamentInspect";
import {
  openStarInspectSky,
  pickStarIds,
  readStarPoints,
  seedStarOwnership,
  starIdParts,
  tapStar,
  waitForStarInspectSky,
} from "./helpers/newYearStarInspect";
import {
  E2E_BUBBLE_ALIGN_TOLERANCE_PX,
  E2E_WISH_BUBBLE_FADE_MS,
  E2E_WISH_BUBBLE_MARGIN_MS,
  E2E_WISH_BUBBLE_TESTID,
  E2E_WISH_BUBBLE_VISIBLE_MS,
} from "./helpers/wishBubble";

/** MFW-145 (backlog 17.20): tapping a star shows another person's wish bubble or the own popup (new-year project). */
const NEWEST_ZONE = 6;
/** HIGH sky of 6 zones on SwiftShader, plus a reload for the own star. */
const TEST_TIMEOUT_MS = 180_000;
const FADE_TIMEOUT_MS = E2E_WISH_BUBBLE_VISIBLE_MS + E2E_WISH_BUBBLE_FADE_MS + E2E_WISH_BUBBLE_MARGIN_MS;
const DISPLAY_NAME_FALLBACK = "ไม่ระบุชื่อ"; // = DISPLAY_NAME_FALLBACK

const DEVICES = [
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, isMobile: false },
] as const;

const dialog = (page: Page) => page.getByRole("dialog", { name: NEW_YEAR_E2E_INSPECT_DIALOG_TITLE });

/** Bubble over the tapped star: centred on its x, bottom above its y. */
async function expectBubbleOver(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => {
      const bubble = await readBubbleBox(page);
      const at = (await readStarPoints(page)).find((p) => p.id === id);
      if (bubble === null || at === undefined) return false;
      return Math.abs(bubble.cx - at.x) <= E2E_BUBBLE_ALIGN_TOLERANCE_PX && bubble.bottom < at.y;
    })
    .toBe(true);
}

/** Opens the sky, picks two stars: [other, own]. The own one is re-served closed and seeded as this device's, then reloaded. */
async function openWithOwn(page: Page): Promise<{ other: string; own: string }> {
  const sky = await openStarInspectSky(page);
  const [other, own] = await pickStarIds(page, 2);
  sky.closedIds.add(own); // the owner's reveal shows only while the public wish is closed
  await seedStarOwnership(page, own, NEWEST_ZONE);
  await page.reload();
  await waitForStarInspectSky(page);
  return { other, own };
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use({ viewport: device.viewport, hasTouch: true, isMobile: device.isMobile, timezoneId: "Asia/Bangkok" });

    test(`SI1 ${device.name}: another person's star shows the bubble over it, no dialog, gone after the fade`, async ({ page }) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await openStarInspectSky(page);
      const [id] = await pickStarIds(page, 1);
      await tapStar(page, id);
      const bubble = page.getByTestId(E2E_WISH_BUBBLE_TESTID);
      await expect(bubble).toBeVisible();
      await expect(bubble).toContainText(newYearInspectWish(starIdParts(id).slot));
      await expect(bubble).toContainText(DISPLAY_NAME_FALLBACK);
      await expectBubbleOver(page, id);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(bubble).toHaveCount(0, { timeout: FADE_TIMEOUT_MS });
    });

    test(`SI2 ${device.name}: own star opens the popup with its design, the switch and the private reveal over POST only (invariant C)`, async ({ page }) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      const creationBodies: string[] = [];
      page.on("response", async (response) => {
        const url = new URL(response.url());
        if (url.pathname !== NEW_YEAR_E2E_CREATIONS_PATH || response.request().method() !== "GET") return;
        creationBodies.push(await response.text().catch(() => ""));
      });
      const { own } = await openWithOwn(page);
      const mock = await mockPrivateWish(page, own);

      await tapStar(page, own);
      const popup = dialog(page);
      await expect(popup).toBeVisible();
      await expect(popup.getByTestId("inspect-design")).toHaveAttribute(
        "data-design-id",
        NEW_YEAR_E2E_STAR_DESIGNS[starIdParts(own).slot % NEW_YEAR_E2E_STAR_DESIGNS.length],
      );
      await expect(popup.getByRole("switch")).toBeVisible();
      await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);

      await popup.getByRole("button", { name: NEW_YEAR_E2E_REVEAL_LABEL }).click();
      await expect(popup.getByText(E2E_PRIVATE_WISH)).toBeVisible();
      expect(mock.bodies).toHaveLength(1);
      expect(mock.bodies[0].creationId).toBe(own);
      const token = mock.bodies[0].ownerToken;
      expect(typeof token).toBe("string");
      expect(mock.urls.some((u) => u.includes(String(token)))).toBe(false);
      expect(mock.urls.filter((u) => new URL(u).pathname === CHRISTMAS_E2E_PRIVATE_WISH_PATH)).toHaveLength(1);
      expect(creationBodies.length).toBeGreaterThan(0);
      for (const body of creationBodies) expect(body).not.toContain(E2E_PRIVATE_WISH);
    });

    test(`SI3 ${device.name}: screenshots of the bubble and the own popup`, async ({ page }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      const { other, own } = await openWithOwn(page);

      await tapStar(page, other);
      await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toBeVisible();
      await expectBubbleOver(page, other);
      const shoot = async (kind: string) => {
        const file = `new-year-star-${kind}-${device.name}.png`;
        const path = testInfo.outputPath(file);
        await page.screenshot({ path });
        await testInfo.attach(file, { path, contentType: "image/png" });
      };
      await shoot("bubble");
      // Let the bubble go first: its card takes taps, so it must not cover the own star.
      await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0, { timeout: FADE_TIMEOUT_MS });

      await tapStar(page, own);
      await expect(dialog(page)).toBeVisible();
      await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
      await shoot("popup");
    });
  });
}
