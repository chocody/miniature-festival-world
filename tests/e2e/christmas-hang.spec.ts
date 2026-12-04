import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "./fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_HANG_KEYS,
  CHRISTMAS_E2E_HANG_MESH_NAME,
  CHRISTMAS_E2E_HANG_SLOT_KEY,
  christmasE2eTiersOfBand,
  mockChristmasHang,
} from "./fixtures/christmasHangFixtures";
import { E2E_CHRISTMAS_START_CREATE_LABEL } from "./fixtures/landingFixtures";
import { E2E_CHRISTMAS_HANG_BUTTON, E2E_CHRISTMAS_NEXT, E2E_CHRISTMAS_WISH_TEXT_LABEL } from "./fixtures/rateLimitFixtures";
import { CLEAN_WISH } from "./fixtures/wishCopy";
import { routeChristmasWorld, waitForChristmasEvent } from "./helpers/christmas";
import { expectWorldAfterRelease } from "./helpers/release";
import { installSceneProbe } from "./helpers/sceneProbe";

/** MFW-107 (backlog 16.21): hang mode — the open band, the ghost, a tap or the hang button hangs (12 empty bands → band 12). */
const OPEN_BAND = 12;
const SCENE = "[data-christmas-scene]";
/** = TIER_MAX_RENDER_PIXELS.LOW (390 × 844): the documented phone size. */
const PHONE = { width: 390, height: 844 } as const;
/** Technical (test only): the owner-made GLB of the ghost loads on SwiftShader within this (= the ornaments-ready wait). */
const GHOST_READY_TIMEOUT_MS = 20_000;

const root = (page: Page) => page.locator("[data-flow-state]");
const scene = (page: Page) => page.locator(SCENE);

/** Local copy of christmas-rate-limit.spec.ts's toRitual: land in the world, start, customise, wish → RITUAL_RELEASE. */
async function toRitual(page: Page) {
  await page.goto("/");
  await waitForChristmasEvent(page);
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await page.getByRole("button", { name: E2E_CHRISTMAS_START_CREATE_LABEL, exact: true }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await page.getByRole("textbox", { name: E2E_CHRISTMAS_WISH_TEXT_LABEL }).fill(CLEAN_WISH);
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
}

/** Technical (test only): two ghost reads this far apart that agree mean the camera is at rest (no flight re-picks it). */
const GHOST_STABLE_GAP_MS = 500;

/**
 * Polls the DOM (never the camera animation) until hang mode shows the open band and a ghost that two reads GHOST_STABLE_GAP_MS
 * apart agree on; returns the ghost key.
 */
async function waitForGhost(page: Page): Promise<string> {
  await expect(scene(page)).toHaveAttribute("data-hang-band", String(OPEN_BAND));
  await expect(scene(page)).toHaveAttribute("data-hang-ghost", /^\d+\|[\d.e+-]+\|[\d.e+-]+$/);
  let stable = "";
  await expect
    .poll(async () => {
      const a = await scene(page).getAttribute("data-hang-ghost");
      await page.waitForTimeout(GHOST_STABLE_GAP_MS);
      const b = await scene(page).getAttribute("data-hang-ghost");
      stable = a !== null && a === b ? a : "";
      return stable !== "";
    })
    .toBe(true);
  return stable;
}

function parseGhost(key: string) {
  const [tierId, angleDeg, heightRatio] = key.split("|").map(Number);
  return { mode: "CYLINDRICAL_SURFACE", tierId, angleDeg, heightRatio };
}

function expectHangCoord(coord: Record<string, unknown>) {
  expect(Object.keys(coord).sort()).toEqual([...CHRISTMAS_E2E_HANG_KEYS]);
  expect(coord.mode).toBe("CYLINDRICAL_SURFACE");
  expect(christmasE2eTiersOfBand(OPEN_BAND)).toContain(coord.tierId);
}

test("CH1 the hang button hangs at the ghost: one POST, the exact cylindrical coord in the open band, the shared world", async ({
  page,
}) => {
  await routeChristmasWorld(page);
  const mock = await mockChristmasHang(page, { zoneId: OPEN_BAND });
  await toRitual(page);
  const ghost = await waitForGhost(page);
  await expect(scene(page)).toHaveAttribute("data-hang-band-virtual", "false");
  await page.getByRole("button", { name: E2E_CHRISTMAS_HANG_BUTTON }).click();
  await expect.poll(() => mock.requests.length).toBe(1);
  const coord = mock.requests[0].body.coord as Record<string, unknown>;
  expectHangCoord(coord);
  expect(coord).toEqual(parseGhost(ghost));
  await expectWorldAfterRelease(page);
  expect(mock.requests).toHaveLength(1);
});

test("CH2 a tap on the tree hangs without the button: one POST, the exact cylindrical coord in the open band, the shared world", async ({
  page,
}) => {
  await routeChristmasWorld(page);
  const mock = await mockChristmasHang(page, { zoneId: OPEN_BAND });
  await toRitual(page);
  await waitForGhost(page);
  const box = (await scene(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + box.width * 0.1, box.y + box.height / 2);
  await expect.poll(() => mock.requests.length).toBe(1);
  expectHangCoord(mock.requests[0].body.coord as Record<string, unknown>);
  await expectWorldAfterRelease(page);
  expect(mock.requests).toHaveLength(1);
});

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Browser-side structural type of the probed scene (three is not importable from the test runner). */
interface HangProbeWindow {
  __mfwProbe?: {
    scene: {
      traverse(
        visit: (o: { name: string; count?: number; userData: Record<string, unknown>; geometry?: { attributes?: Record<string, unknown> } }) => void,
      ): void;
    } | null;
  };
}

/** The hang mesh as drawn: its slot key, instance count and whether it draws the owner-made model (vertex colours). */
async function readHangMesh(page: Page) {
  return page.evaluate(
    ({ name, slotKey }) => {
      const probeScene = (window as unknown as HangProbeWindow).__mfwProbe?.scene;
      const found: { slot: string | null; count: number; glb: boolean }[] = [];
      probeScene?.traverse((o) => {
        if (o.name !== name) return;
        const slot = o.userData[slotKey];
        found.push({ slot: typeof slot === "string" ? slot : null, count: o.count ?? 0, glb: Boolean(o.geometry?.attributes?.color) });
      });
      return found[0] ?? null;
    },
    { name: CHRISTMAS_E2E_HANG_MESH_NAME, slotKey: CHRISTMAS_E2E_HANG_SLOT_KEY },
  );
}

for (const preset of ["DAY", "NIGHT"] as const) {
  test(`CH3 screenshot of the ghost, ${preset}`, async ({ page }, testInfo) => {
    test.slow();
    await page.setViewportSize(PHONE);
    await installSceneProbe(page);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
    await routeChristmasWorld(page);
    await mockChristmasHang(page, { zoneId: OPEN_BAND });
    await toRitual(page);
    const ghost = await waitForGhost(page);
    await expect(scene(page)).toHaveAttribute("data-light-preset", preset);
    await expect
      .poll(() => readHangMesh(page), { timeout: GHOST_READY_TIMEOUT_MS })
      .toEqual({ slot: ghost, count: 1, glb: true });
    await twoFrames(page);
    const file = `hang-ghost-${preset.toLowerCase()}.png`;
    const path = testInfo.outputPath(file);
    await page.screenshot({ path });
    await testInfo.attach(file, { path, contentType: "image/png" });
  });
}
