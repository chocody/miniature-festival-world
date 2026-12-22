import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { CHRISTMAS_E2E_FIND_MY_BAND, CHRISTMAS_E2E_FIND_MY_SIBLING_ID } from "./fixtures/christmasFindMyFixtures";
import { CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS } from "./fixtures/christmasGuidingStarFixtures";
import { CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS } from "./fixtures/christmasOrnamentFixtures";
import { openChristmasTreeForFindMy, readOrnamentProjection } from "./helpers/christmasFindMy";
import { readGuidingStar, type GuidingStarProbe } from "./helpers/christmasGuidingStar";
import { seededCreationId } from "./helpers/christmasNavigator";
import { readRenderedFrames } from "./helpers/christmasTreeLights";
import { E2E_FIND_MY_BUTTON_NAME } from "./helpers/hud";
import { E2E_KRATHONG_MARK_SCALE, installSceneProbe } from "./helpers/sceneProbe";
import { forceTier } from "./helpers/stage";
import { E2E_WISH_BUBBLE_TESTID } from "./helpers/wishBubble";

/*
 * MFW-170 (backlog 16.48): Find My sends the guiding star from the newest band to this device's ornament (band 2, far side). The page
 * clock is paused and stepped one frame at a time, so the flight is the same on any machine and a mid-flight picture is exact.
 */

const SCENE = "[data-christmas-scene]";
const OWN_ID = seededCreationId(CHRISTMAS_E2E_FIND_MY_BAND);
const LOW = { memory: 2, cores: 2 } as const;
const HIGH = { memory: 8, cores: 8 } as const;
const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;
const TEST_TIMEOUT_MS = 180_000;
/** Far more stepped frames than any flight needs (about 24). */
const MAX_FRAMES = 60;
/** The picture: the star has left the middle and the tree is in view again. */
const MID_FLIGHT_FRAME = 8;
/** Test only: the star lands on the ornament's body, below its hook (the instance's origin), so compare within its size on screen. */
const LANDING_TOLERANCE_PX = 60;
const SCALE_TOLERANCE = 1e-6;

const scene = (page: Page) => page.locator(SCENE);
const pressFindMy = (page: Page) => page.getByRole("button", { name: E2E_FIND_MY_BUTTON_NAME }).click();
const step = (page: Page) => page.clock.runFor(CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS);
const isLeading = async (page: Page) => (await scene(page).getAttribute("data-guiding-star")) === "lead";

async function open(page: Page, tier: { memory: number; cores: number }): Promise<void> {
  await installSceneProbe(page);
  await forceTier(page, tier.memory, tier.cores);
  await page.clock.install();
  await openChristmasTreeForFindMy(page);
}

/** Presses Find My on a stopped clock and steps until the star is on its way (the band may load first). */
async function sendStar(page: Page): Promise<void> {
  await pressFindMy(page);
  await expect
    .poll(async () => {
      if (!(await isLeading(page))) await step(page);
      return isLeading(page);
    })
    .toBe(true);
}

/** Steps to the landing; every frame on the way the star is drawn, on the canvas, with no HUD over it. */
async function flyToLanding(page: Page, onFrame?: (frame: number) => Promise<void>): Promise<GuidingStarProbe[]> {
  const path: GuidingStarProbe[] = [];
  for (let i = 0; i < MAX_FRAMES; i++) {
    await step(page);
    if (!(await isLeading(page))) return path;
    const star = await readGuidingStar(page);
    expect(star).toMatchObject({ visible: true, clear: true });
    path.push(star!);
    await onFrame?.(i);
  }
  throw new Error("the guiding star never landed");
}

async function expectNothingOpened(page: Page): Promise<void> {
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
}

async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test.describe("default motion", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const size of [
    { name: "phone", viewport: PHONE, tier: LOW },
    { name: "desktop", viewport: DESKTOP, tier: HIGH },
  ] as const) {
    test(`GS1 ${size.name}: the star leads from the middle of the view to the own ornament, which then holds the mark; a drag removes it`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(TEST_TIMEOUT_MS);
      await page.setViewportSize(size.viewport);
      await open(page, size.tier);
      await page.clock.pauseAt(Date.now() + TEST_TIMEOUT_MS);

      await sendStar(page);
      const path = await flyToLanding(page, async (i) => {
        if (i === MID_FLIGHT_FRAME) await shoot(page, testInfo, `guiding-star-${size.name}-flight`);
      });
      expect(path.length).toBeGreaterThan(MID_FLIGHT_FRAME);
      expect(Math.abs(path[0].x - size.viewport.width / 2)).toBeLessThan(size.viewport.width / 6);
      await expect(scene(page)).toHaveAttribute("data-guiding-star-landings", "1");
      const ornament = (await readOrnamentProjection(page, OWN_ID, CHRISTMAS_E2E_FIND_MY_SIBLING_ID))!;
      const last = path.at(-1)!;
      expect(ornament.facing).toBe(true);
      expect(Math.hypot(last.x - ornament.x, last.y - ornament.y)).toBeLessThan(LANDING_TOLERANCE_PX);
      await step(page);
      await step(page);
      await step(page);
      await shoot(page, testInfo, `guiding-star-${size.name}-burst`);

      // The mark holds, nothing opened, and once the burst is over the still scene draws no more frames for the star.
      await page.clock.resume();
      await expect.poll(async () => (await readGuidingStar(page))?.visible, { timeout: CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS }).toBe(false);
      await expect
        .poll(
          async () => {
            const o = await readOrnamentProjection(page, OWN_ID, CHRISTMAS_E2E_FIND_MY_SIBLING_ID);
            return o !== null && Math.abs(o.scaleRatio - E2E_KRATHONG_MARK_SCALE) <= SCALE_TOLERANCE;
          },
          { timeout: CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS },
        )
        .toBe(true);
      await expectNothingOpened(page);

      // The ornament is in front now: a second press is a short hop. A drag removes the star at once.
      await page.clock.pauseAt(Date.now() + 2 * TEST_TIMEOUT_MS);
      await sendStar(page);
      const hop = await flyToLanding(page);
      const farthest = Math.max(...hop.map((s) => Math.hypot(s.x - ornament.x, s.y - ornament.y)));
      expect(farthest).toBeGreaterThan(LANDING_TOLERANCE_PX / 2);
      await expect(scene(page)).toHaveAttribute("data-guiding-star-landings", "2");

      await sendStar(page);
      await step(page);
      await step(page);
      expect(await readGuidingStar(page)).toMatchObject({ visible: true });
      const { width, height } = size.viewport;
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.down();
      await page.mouse.move(width / 2 + 60, height / 2, { steps: 4 });
      expect(await isLeading(page)).toBe(false);
      expect(await readGuidingStar(page)).toMatchObject({ visible: false, quads: 0 });
      await page.mouse.up();
      await expect(scene(page)).toHaveAttribute("data-guiding-star-landings", "2");
      await expectNothingOpened(page);
    });
  }
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce", viewport: PHONE });

  test("GS2 no star and no trail: the camera cuts and the mark shows", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    await open(page, LOW);
    await pressFindMy(page);
    await expect
      .poll(async () => {
        const o = await readOrnamentProjection(page, OWN_ID, CHRISTMAS_E2E_FIND_MY_SIBLING_ID);
        return o !== null && o.facing && o.inView && Math.abs(o.scaleRatio - E2E_KRATHONG_MARK_SCALE) <= SCALE_TOLERANCE;
      }, { timeout: CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS })
      .toBe(true);
    expect(await readGuidingStar(page)).toMatchObject({ visible: false, quads: 0 });
    expect(await scene(page).getAttribute("data-guiding-star-landings")).toBeNull();
    const frames = await readRenderedFrames(page);
    await page.clock.runFor(1_000);
    expect((await readRenderedFrames(page)) - frames).toBeLessThan(30);
    await expectNothingOpened(page);
  });
});
