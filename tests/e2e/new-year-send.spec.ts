import { expect, test, type Page } from "@playwright/test";
import { NEW_YEAR_E2E_NAV_MIN_TARGET_PX } from "./fixtures/newYearFindMyFixtures";
import { NEW_YEAR_E2E_SLOT_TABLE, NEW_YEAR_E2E_SLOT_UV_DENOMINATOR } from "./fixtures/newYearFixtures";
import {
  E2E_NEW_YEAR_FLICK_UP,
  E2E_NEW_YEAR_SEND_BUTTON,
  E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS,
  NEW_YEAR_E2E_SEND_KEYS,
} from "./fixtures/newYearSendFixtures";
import { flickUp, parseSendGhost, readSendGhostMesh, readSendGhostPoint, toNewYearSend, waitForSendGhost } from "./helpers/newYearSend";
import { expectWorldAfterRelease } from "./helpers/release";

/**
 * MFW-141 (story 17.16): send mode — the camera holds the open zone, a ghost star marks the free slot, and the ส่งดาว button or an
 * upward flick sends the star there (one POST, the exact PLANAR_ZONE coord in the open zone), then the flow reaches the shared world.
 */

const SCENE = "[data-new-year-scene]";
/** = TIER_MAX_RENDER_PIXELS.LOW (390 × 844): the documented phone size. */
const PHONE = { width: 390, height: 844 } as const;

/** Stars already in the open zone (the first slots of the table). */
const TAKEN = 10;

const scene = (page: Page) => page.locator(SCENE);
const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test.use({ viewport: PHONE });

function expectSentCoord(coord: Record<string, unknown>, ghost: string, zone: number) {
  expect(Object.keys(coord).sort()).toEqual([...NEW_YEAR_E2E_SEND_KEYS]);
  const parsed = parseSendGhost(ghost);
  expect(parsed.zone).toBe(zone);
  expect(coord).toEqual(parsed.coord);
  const row = [Number(coord.u) * NEW_YEAR_E2E_SLOT_UV_DENOMINATOR, Number(coord.v) * NEW_YEAR_E2E_SLOT_UV_DENOMINATOR];
  expect(NEW_YEAR_E2E_SLOT_TABLE.map((r) => [...r])).toContainEqual(row);
}

test("NYS1 the ส่งดาว button sends at the ghost: one POST, the exact mode/u/v coord in open zone 6, the shared world", async ({
  page,
}) => {
  test.slow();
  const mock = await toNewYearSend(page, { fullZoneIds: [], postZoneId: 6 });
  const ghost = await waitForSendGhost(page, 6);
  await expect(scene(page)).toHaveAttribute("data-send-zone-virtual", "false");
  await page.getByRole("button", { name: E2E_NEW_YEAR_SEND_BUTTON, exact: true }).click();
  await expect.poll(() => mock.requests.length).toBe(1);
  expectSentCoord(mock.requests[0].body.coord as Record<string, unknown>, ghost, 6);
  await expectWorldAfterRelease(page);
  expect(mock.requests).toHaveLength(1);
});

test("NYS2 an upward swipe sends at the ghost in a new zone 7: one POST, the exact mode/u/v coord, the shared world", async ({
  page,
}) => {
  test.slow();
  const mock = await toNewYearSend(page, { fullZoneIds: [6], postZoneId: 7 });
  const ghost = await waitForSendGhost(page, 7);
  await expect(scene(page)).toHaveAttribute("data-send-zone-virtual", "true");
  await flickUp(page);
  await expect(scene(page)).toHaveAttribute("data-send-gesture", E2E_NEW_YEAR_FLICK_UP);
  await expect.poll(() => mock.requests.length).toBe(1);
  expectSentCoord(mock.requests[0].body.coord as Record<string, unknown>, ghost, 7);
  await expectWorldAfterRelease(page);
  expect(mock.requests).toHaveLength(1);
});

for (const [size, viewport] of [
  ["phone", PHONE],
  ["desktop", { width: 1440, height: 900 }],
] as const) {
  test(`NYS4 ${size} (MFW-178): the default spot is a free slot in view, clear of the HUD, and it does not move`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(viewport);
    await toNewYearSend(page, { fullZoneIds: [], partialZones: { 6: TAKEN }, postZoneId: 6 });
    const ghost = await waitForSendGhost(page, 6);
    const { coord } = parseSendGhost(ghost);
    const row = NEW_YEAR_E2E_SLOT_TABLE.findIndex(
      ([uq, vq]) => uq === coord.u * NEW_YEAR_E2E_SLOT_UV_DENOMINATOR && vq === coord.v * NEW_YEAR_E2E_SLOT_UV_DENOMINATOR,
    );
    expect(row).toBeGreaterThanOrEqual(TAKEN);
    // The camera pans to it on a phone; then the whole touch target is on screen and nothing covers its middle.
    await expect
      .poll(
        async () => {
          const p = await readSendGhostPoint(page);
          if (p === null) return null;
          const half = NEW_YEAR_E2E_NAV_MIN_TARGET_PX / 2;
          return p.onCanvas && p.x >= half && p.x <= viewport.width - half && p.y >= half && p.y <= viewport.height - half;
        },
        { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS },
      )
      .toBe(true);
    await expect(scene(page)).toHaveAttribute("data-send-ghost", ghost);
  });
}

for (const [name, fullZoneIds, zone] of [
  ["send-ghost-open.png", [5], 6],
  ["send-ghost-new-zone.png", [6], 7],
] as const) {
  test(`NYS3 screenshot of the ghost in zone ${zone} (${name})`, async ({ page }, testInfo) => {
    test.slow();
    await toNewYearSend(page, { fullZoneIds, postZoneId: zone });
    const ghost = await waitForSendGhost(page, zone);
    await expect
      .poll(() => readSendGhostMesh(page), { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS })
      .toEqual({ key: ghost, source: "body", visible: true });
    await twoFrames(page);
    const path = testInfo.outputPath(name);
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  });
}
