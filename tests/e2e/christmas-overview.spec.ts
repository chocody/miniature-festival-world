import { expect, test } from "@playwright/test";
import {
  CHRISTMAS_E2E_BAND_2_MIDDLE_Y,
  CHRISTMAS_E2E_OVERVIEW_VILLAGE_RADIUS,
  CHRISTMAS_E2E_STAR_TIP_Y,
} from "./fixtures/christmasOverviewFixtures";
import { projectToClient, readCamera } from "./helpers/cameraProbe";
import {
  expectOverview,
  openOverviewTree,
  OVERVIEW_SCENE,
  overviewButton,
  pinch,
  readOverview,
} from "./helpers/christmasOverview";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { waitForCameraRest } from "./helpers/sceneProbe";
import { readRenderedFrames } from "./helpers/christmasTreeLights";

/** MFW-173 (backlog 16.49): pull back to the whole Christmas tree and dive in. */
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const SMALL = { name: "small", width: 360, height: 640 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;
const PANEL = '[data-overlay-slot="panel"]';
const NAV = '[data-testid="zone-navigator"]';
/** HIGH trees of up to 40 bands on SwiftShader: a desktop view needs about 30 s on the CI runner. Every wait keeps its own limit. */
const TEST_TIMEOUT_MS = 180_000;
test.describe.configure({ timeout: TEST_TIMEOUT_MS });
/** Test only: a pixel of rounding. */
const PX = 1;

const SHOTS = [
  { bands: 1, own: [1], preset: "DAY", size: PHONE },
  { bands: 1, own: [1], preset: "NIGHT", size: PHONE },
  { bands: 5, own: [1, 2, 4, 5], preset: "DAY", size: PHONE },
  { bands: 5, own: [1, 2, 4, 5], preset: "NIGHT", size: PHONE },
  { bands: 12, own: [2, 7, 12], preset: "NIGHT", size: PHONE },
  { bands: 5, own: [1, 2, 4, 5], preset: "NIGHT", size: SMALL },
  { bands: 1, own: [1], preset: "DAY", size: DESKTOP },
  { bands: 5, own: [1, 2, 4, 5], preset: "DAY", size: DESKTOP },
  { bands: 5, own: [1, 2, 4, 5], preset: "NIGHT", size: DESKTOP },
  { bands: 12, own: [2, 7, 12], preset: "DAY", size: DESKTOP },
  { bands: 12, own: [2, 7, 12], preset: "NIGHT", size: DESKTOP },
] as const;

for (const s of SHOTS) {
  test(`OV1 screenshot ${s.bands} bands ${s.preset} ${s.size.name}`, async ({ page }, testInfo) => {
    await openOverviewTree(page, s);
    await overviewButton(page).click();
    await expectOverview(page, "open");
    const file = `christmas-overview-${s.bands}-${s.preset}-${s.size.name}.png`.toLowerCase();
    const path = testInfo.outputPath(file);
    await page.screenshot({ path });
    await testInfo.attach(file, { path, contentType: "image/png" });
  });
}

for (const size of [PHONE, DESKTOP]) {
  for (const bands of [1, 5] as const) {
    test(`OV2 ${size.name}: a tree of ${bands} band(s) and its village fit beside the panel; the button returns`, async ({ page }) => {
      const requests = await openOverviewTree(page, { bands, own: [bands], size });
      const before = { camera: await readCamera(page), view: await readOverview(page) };
      const asked = requests.length;
      await expect(overviewButton(page)).toHaveAttribute("aria-pressed", "false");
      await overviewButton(page).click();
      await expectOverview(page, "open");
      await expect(overviewButton(page)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(NAV)).toHaveCount(0);

      const panel = (await page.locator(PANEL).boundingBox())!;
      const free = size === PHONE ? { right: size.width, bottom: panel.y } : { right: panel.x, bottom: size.height };
      const star = (await projectToClient(page, { x: 0, y: CHRISTMAS_E2E_STAR_TIP_Y[bands], z: 0 }))!;
      const R = CHRISTMAS_E2E_OVERVIEW_VILLAGE_RADIUS;
      const front = (await projectToClient(page, { x: 0, y: 0, z: R }))!;
      const [left, right] = [(await projectToClient(page, { x: -R, y: 0, z: 0 }))!, (await projectToClient(page, { x: R, y: 0, z: 0 }))!];
      expect(star.y).toBeGreaterThanOrEqual(-PX);
      expect(front.y).toBeLessThanOrEqual(free.bottom + PX);
      expect(left.x).toBeGreaterThanOrEqual(-PX);
      expect(right.x).toBeLessThanOrEqual(free.right + PX);
      expect((await readOverview(page)).ownPoints).toBe(1);
      expect(requests.slice(asked)).toEqual([]);

      await overviewButton(page).click();
      await expectOverview(page, "closed");
      const after = { camera: await readCamera(page), view: await readOverview(page) };
      expect(after.view.zoom).toBeCloseTo(before.view.zoom, 6);
      expect(after.view.shifted).toBe(false);
      expect(after.view.ownPoints).toBe(0);
      for (const axis of ["x", "y", "z"] as const) expect(after.camera![axis]).toBeCloseTo(before.camera![axis], 2);
      expect(requests.slice(asked)).toEqual([]);
    });
  }
}

test("OV3 many bands: opening and travelling request nothing; a tap dives to that band, and only its window loads", async ({ page }) => {
  const requests = await openOverviewTree(page, { bands: 40, own: [2, 39], size: PHONE });
  const scene = page.locator(OVERVIEW_SCENE);
  const normal = (await readOverview(page)).zoom;
  const asked = requests.length;
  await overviewButton(page).click();
  await expectOverview(page, "open");
  for (let i = 0; i < 4; i++) {
    await page.mouse.move(195, 150);
    await page.mouse.down();
    await page.mouse.move(195, 600, { steps: 8 }); // up the tree
    await page.mouse.up();
    await waitForCameraRest(page);
  }
  await expect(scene).toHaveAttribute("data-tree-overview", "open");
  await expect(scene).toHaveAttribute("data-tree-current-band", "40");
  expect(requests.slice(asked)).toEqual([]);

  const plain = (await scene.getAttribute("data-tree-plain-bands"))!.split(",").map(Number);
  expect(Math.max(...plain)).toBeLessThan(38); // far from the visitor's own window
  await page.mouse.click(PHONE.width / 2, 350); // the trunk's axis is in the middle of the screen
  await expectOverview(page, "closed");
  expect((await readOverview(page)).zoom).toBeCloseTo(normal, 6);
  const band = Number(await scene.getAttribute("data-tree-current-band"));
  expect(band).toBeLessThan(38);
  await expect(page.locator(NAV)).toHaveAttribute("data-zone-id", String(band));
  await expect
    .poll(() => [...new Set(requests.slice(asked).flatMap((r) => new URL(r, "http://x").searchParams.getAll("zone").map(Number)))].sort((a, b) => a - b))
    .toEqual([band - 2, band - 1, band, band + 1, band + 2]);
});

test("OV4 a tap in the overview dives to its spot: no bubble, no light wave, no village reaction", async ({ page }) => {
  await openOverviewTree(page, { bands: 5, own: [5], size: DESKTOP });
  const scene = page.locator(OVERVIEW_SCENE);
  await overviewButton(page).click();
  await expectOverview(page, "open");
  const house = (await projectToClient(page, { x: 6, y: 0.5, z: 3 }))!; // the village only
  await page.mouse.click(house.x, house.y);
  await expect(scene).toHaveAttribute("data-scene-input", "TAP_INTERACT");
  await expect(scene).toHaveAttribute("data-tree-overview", "open");
  const at = (await projectToClient(page, { x: 0, y: CHRISTMAS_E2E_BAND_2_MIDDLE_Y, z: 0 }))!;
  await page.mouse.click(at.x, at.y);
  await expectOverview(page, "closed");
  await expect(scene).toHaveAttribute("data-tree-current-band", "2");
  await expect(page.getByTestId("wish-bubble")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(scene).not.toHaveAttribute("data-tree-light-waves", /.*/);
  await expect(scene).not.toHaveAttribute("data-gimmick-count", /[1-9]/);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("OV5 an ordinary pinch stays; one that goes on opens the overview; spreading returns", async ({ page }) => {
    await openOverviewTree(page, { bands: 5, size: PHONE });
    const scene = page.locator(OVERVIEW_SCENE);
    const normal = (await readOverview(page)).zoom;
    const at = { x: 195, y: 400 };
    await pinch(page, at, 300, 225);
    await expect.poll(async () => (await readOverview(page)).zoom / normal).toBeCloseTo(0.75, 2);
    await expect(scene).toHaveAttribute("data-tree-overview", "closed");
    await pinch(page, at, 300, 150);
    await expectOverview(page, "open");
    await pinch(page, at, 150, 260);
    await expectOverview(page, "closed");
    expect((await readOverview(page)).zoom / normal).toBeCloseTo(0.75, 2);
  });
});

test("OV6 Find My from the overview flies in to the ornament", async ({ page }) => {
  await openOverviewTree(page, { bands: 12, own: [2], size: PHONE });
  const normal = (await readOverview(page)).zoom;
  await overviewButton(page).click();
  await expectOverview(page, "open");
  await page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
  await expectOverview(page, "closed");
  await expect(page.locator(OVERVIEW_SCENE)).toHaveAttribute("data-tree-current-band", "2");
  await expect(page.locator('[data-testid="find-my-status"]')).toHaveAttribute("data-find-my-status", "found");
  expect((await readOverview(page)).zoom).toBeCloseTo(normal, 6);
});

test("OV7 turning the phone re-frames the overview; starting an ornament ends it", async ({ page }) => {
  await openOverviewTree(page, { bands: 5, size: PHONE });
  await overviewButton(page).click();
  await expectOverview(page, "open");
  await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
  const star = async () => (await projectToClient(page, { x: 0, y: CHRISTMAS_E2E_STAR_TIP_Y[5], z: 0 }))!.y;
  const foot = async () => (await projectToClient(page, { x: 0, y: 0, z: 0 }))!.y;
  await expect.poll(star).toBeGreaterThan(0);
  await expect.poll(foot).toBeLessThan(PHONE.width);
  await expect.poll(star).toBeLessThan(PHONE.width / 2);
  await page.getByTestId("start-create").click();
  await expect(page.locator(OVERVIEW_SCENE)).toHaveAttribute("data-interaction-mode", "CUSTOMIZE");
  await expect(page.locator(OVERVIEW_SCENE)).toHaveAttribute("data-tree-overview", "closed");
  expect((await readOverview(page)).shifted).toBe(false);
});

for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
  test(`OV8 ${tier}: this device's ornaments show as points, and a still overview draws no frames`, async ({ page }) => {
    await openOverviewTree(page, { bands: 10, own: [1, 9], size: PHONE, tier });
    await overviewButton(page).click();
    await expectOverview(page, "open");
    const open = await readOverview(page);
    expect(open.ownPoints).toBe(2);
    const frame = await readRenderedFrames(page);
    await page.waitForTimeout(500);
    expect(await readRenderedFrames(page)).toBe(frame);
  });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("OV9 an instant cut both ways", async ({ page }) => {
    await openOverviewTree(page, { bands: 5, size: PHONE });
    const scene = page.locator(OVERVIEW_SCENE);
    await scene.evaluate((el) => {
      const seen: string[] = [];
      (window as unknown as { __overviewStates: string[] }).__overviewStates = seen;
      new MutationObserver(() => seen.push(el.getAttribute("data-tree-overview")!)).observe(el, { attributeFilter: ["data-tree-overview"] });
    });
    await overviewButton(page).click();
    await expectOverview(page, "open");
    await overviewButton(page).click();
    await expectOverview(page, "closed");
    const seen = await page.evaluate(() => (window as unknown as { __overviewStates: string[] }).__overviewStates);
    expect(new Set(seen)).toEqual(new Set(["open", "closed"]));
  });
});
