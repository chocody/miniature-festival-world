import { expect, test, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_HANG_MOTION_PHASES,
  christmasE2eTiersOfBand,
  mockChristmasHang,
  type MockedHangPlacement,
} from "./fixtures/christmasHangFixtures";
import { E2E_CHRISTMAS_HANG_BUTTON } from "./fixtures/rateLimitFixtures";
import { routeChristmasWorld } from "./helpers/christmas";
import {
  readHangFrames,
  readHangMeshSlot,
  readHangMotionLog,
  recordHangFrames,
  recordHangMotion,
  slotKeyOf,
  toChristmasRitual,
  waitForHangGhost,
} from "./helpers/christmasHang";
import { expectWorldAfterRelease } from "./helpers/release";
import { installSceneProbe, readProgramCount } from "./helpers/sceneProbe";

/*
 * MFW-108 (backlog 16.22): the hang flight, sparkle and swing, and the server moves (12 empty bands → the open band is 12). The motion
 * is read from DOM attributes through a MutationObserver log and from the scene probe, never from the animation itself (SwiftShader).
 */
const OPEN_BAND = 12;
const NEXT_BAND = OPEN_BAND + 1;
const SCENE = "[data-christmas-scene]";
const [, FLIGHT, MOVE, SWING, REST] = CHRISTMAS_E2E_HANG_MOTION_PHASES;
/** Technical (test only): the owner-made GLB and the first frames on SwiftShader (= the ghost-ready wait of christmas-hang.spec.ts). */
const MESH_READY_TIMEOUT_MS = 20_000;

const root = (page: Page) => page.locator("[data-flow-state]");
const scene = (page: Page) => page.locator(SCENE);
type SentCoord = Record<string, unknown>;

/** The moved coord: the neighbour tier of the sent one in `band` (same angle / height), or the same tier index in another band. */
function neighbourTier(sent: SentCoord): SentCoord {
  const tiers = christmasE2eTiersOfBand(OPEN_BAND);
  const i = tiers.indexOf(Number(sent.tierId));
  return { ...sent, tierId: tiers[i + 1] ?? tiers[i - 1] };
}
function sameIndexIn(band: number, sent: SentCoord): SentCoord {
  const i = christmasE2eTiersOfBand(OPEN_BAND).indexOf(Number(sent.tierId));
  return { ...sent, tierId: christmasE2eTiersOfBand(band)[i] };
}

/** `phases` appear in this order in `log` (other values may sit between them). */
function expectInOrder(log: readonly (string | null)[], phases: readonly string[]) {
  let from = 0;
  for (const p of phases) {
    const at = log.indexOf(p, from);
    expect(at, `${p} after index ${from} in ${JSON.stringify(log)}`).toBeGreaterThanOrEqual(0);
    from = at + 1;
  }
}

const maxOf = (values: readonly (string | null)[]) => Math.max(...values.map((v) => Number(v ?? 0)));

/** Hangs at the ghost with the button; `respond` decides what the mocked server stores. Returns the moved / echoed slot key. */
async function hangWith(page: Page, respond?: (sent: SentCoord) => MockedHangPlacement) {
  await installSceneProbe(page);
  await routeChristmasWorld(page);
  let placed: MockedHangPlacement | null = null;
  const mock = await mockChristmasHang(page, {
    zoneId: OPEN_BAND,
    respond: (sent) => (placed = respond ? respond(sent) : { zoneId: OPEN_BAND, coord: sent }),
  });
  await toChristmasRitual(page);
  const ghost = await waitForHangGhost(page, OPEN_BAND);
  await recordHangMotion(page);
  await recordHangFrames(page);
  return {
    ghost,
    mock,
    async hang() {
      await page.getByRole("button", { name: E2E_CHRISTMAS_HANG_BUTTON }).click();
      await expect.poll(() => mock.requests.length).toBe(1);
      return slotKeyOf((placed as MockedHangPlacement | null)!.coord as { tierId: unknown; angleDeg: unknown; heightRatio: unknown });
    },
  };
}

test("HFE1 the ornament flies, sparkles, swings and rests on the ghost; no new shader program", async ({ page }) => {
  test.slow();
  const run = await hangWith(page);
  await expect.poll(() => readHangMeshSlot(page), { timeout: MESH_READY_TIMEOUT_MS }).toBe(run.ghost);
  await expect.poll(() => readProgramCount(page)).not.toBeNull();
  const programsBefore = (await readProgramCount(page))!;
  const key = await run.hang();
  expect(key).toBe(run.ghost);
  await expectWorldAfterRelease(page);
  expectInOrder(await readHangMotionLog(page), [FLIGHT, SWING, REST]);
  expect(await readHangMotionLog(page)).not.toContain(MOVE);
  expect(maxOf(await readHangMotionLog(page, "data-hang-sparkles"))).toBeGreaterThanOrEqual(1);
  expect(await readHangMotionLog(page, "data-hang-moves")).toEqual(["0"]);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "false");
  await expect.poll(() => readHangMeshSlot(page)).toBe(run.ghost); // the own ornament until the stream has it
  expect(await readProgramCount(page)).toBe(programsBefore);
});

test("HFE2 a server move inside the band bumps the ornament to its final slot", async ({ page }) => {
  test.slow();
  const run = await hangWith(page, (sent) => ({ zoneId: OPEN_BAND, coord: neighbourTier(sent) }));
  const moved = await run.hang();
  expect(moved).not.toBe(run.ghost);
  await expectWorldAfterRelease(page);
  expectInOrder(await readHangMotionLog(page), [FLIGHT, MOVE, SWING, REST]);
  expect(maxOf(await readHangMotionLog(page, "data-hang-moves"))).toBe(1);
  expect(maxOf(await readHangMotionLog(page, "data-hang-sparkles"))).toBeGreaterThanOrEqual(1);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "true");
  await expect(scene(page)).toHaveAttribute("data-tree-band-count", String(OPEN_BAND));
  await expect.poll(() => readHangMeshSlot(page)).toBe(moved);
});

test("HFE3 a server move to a new band grows the tree and the camera follows the ornament", async ({ page }) => {
  test.slow();
  const run = await hangWith(page, (sent) => ({ zoneId: NEXT_BAND, coord: sameIndexIn(NEXT_BAND, sent) }));
  const moved = await run.hang();
  await expectWorldAfterRelease(page);
  expect(await readHangMotionLog(page, "data-tree-band-count")).toContain(String(NEXT_BAND));
  expect(await readHangMotionLog(page, "data-tree-current-band")).toContain(String(NEXT_BAND));
  expect(await readHangMotionLog(page, "data-hang-band")).toContain(String(NEXT_BAND));
  expectInOrder(await readHangMotionLog(page), [FLIGHT, MOVE, SWING, REST]);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "true");
  // The hanging view ends when the ornament settles: it is read frame by frame while it lasts.
  const frames = await readHangFrames(page);
  const onNewBand = frames.filter((f) => f.slot === moved && f.bandCount === String(NEXT_BAND));
  expect(onNewBand.length, `frames on band ${NEXT_BAND}: ${frames.length} recorded`).toBeGreaterThan(0);
  // The camera came to rest on the grown tree with the settled ornament in view (the last hanging frame).
  const last = frames[frames.length - 1];
  expect(last).toEqual({ slot: moved, bandCount: String(NEXT_BAND), inView: true, cameraStill: true });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("HFE4 (F) a server move under reduced motion is instant: no flight, move or swing; a static sparkle", async ({ page }) => {
    test.slow();
    const run = await hangWith(page, (sent) => ({ zoneId: OPEN_BAND, coord: neighbourTier(sent) }));
    await expect(root(page)).toHaveAttribute("data-reduced-motion", "true");
    const moved = await run.hang();
    await expectWorldAfterRelease(page);
    const log = await readHangMotionLog(page);
    for (const p of [FLIGHT, MOVE, SWING]) expect(log).not.toContain(p);
    expect(log).toContain(REST);
    expect(await readHangMotionLog(page, "data-hang-moves")).toEqual(["0"]);
    await expect.poll(async () => maxOf(await readHangMotionLog(page, "data-hang-sparkles"))).toBeGreaterThanOrEqual(1);
    await expect.poll(() => readHangMeshSlot(page)).toBe(moved);
  });
});
