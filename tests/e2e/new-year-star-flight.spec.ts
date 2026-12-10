import { expect, test, type Page } from "@playwright/test";
import { NEW_YEAR_E2E_SLOT_TABLE, NEW_YEAR_E2E_SLOT_UV_DENOMINATOR } from "./fixtures/newYearFixtures";
import {
  E2E_NEW_YEAR_SEND_BUTTON,
  E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS,
  NEW_YEAR_E2E_STAR_MOTION_PHASES,
} from "./fixtures/newYearSendFixtures";
import { parseSendGhost, readSendGhostMesh, readStarMotionLog, recordStarMotion, toNewYearSend, waitForSendGhost } from "./helpers/newYearSend";
import { expectWorldAfterRelease } from "./helpers/release";
import { readProgramCount } from "./helpers/sceneProbe";

/*
 * MFW-142 (story 17.17): the star flight, trail and server moves in the open zone 6 (6 empty zones). The motion is read from DOM
 * attributes through a MutationObserver log and from the scene probe, never from the animation itself (SwiftShader).
 */
const OPEN_ZONE = 6;
const NEXT_ZONE = OPEN_ZONE + 1;
const [, FLIGHT, MOVE, SWING, REST] = NEW_YEAR_E2E_STAR_MOTION_PHASES;
const PHONE = { width: 390, height: 844 } as const;

const root = (page: Page) => page.locator("[data-flow-state]");

test.use({ viewport: PHONE });

type SentCoord = Record<string, unknown>;
interface Placement {
  readonly zoneId: number;
  readonly coord: Record<string, unknown>;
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
const keyOf = (zone: number, coord: SentCoord) => `${zone}|${coord.u}|${coord.v}`;

/** The first slot-table row whose u / v differ from the sent coord. */
function otherSlot(sent: SentCoord): SentCoord {
  const row = NEW_YEAR_E2E_SLOT_TABLE.find(
    ([uq, vq]) =>
      uq / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR !== sent.u || vq / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR !== sent.v,
  )!;
  return { mode: "PLANAR_ZONE", u: row[0] / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR, v: row[1] / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR };
}

/** Sends at the ghost with the button; `respond` decides what the mocked server stores. Returns the ghost and the stored placement. */
async function sendWith(page: Page, respond?: (sent: SentCoord) => Placement) {
  let placed: Placement | null = null;
  const mock = await toNewYearSend(page, {
    fullZoneIds: [],
    postZoneId: OPEN_ZONE,
    respond: (sent) => (placed = respond ? respond(sent) : { zoneId: OPEN_ZONE, coord: sent }),
  });
  const ghost = await waitForSendGhost(page, OPEN_ZONE);
  await recordStarMotion(page);
  return {
    ghost,
    async send() {
      await page.getByRole("button", { name: E2E_NEW_YEAR_SEND_BUTTON, exact: true }).click();
      await expect.poll(() => mock.requests.length).toBe(1);
      const p = placed as Placement | null;
      return keyOf(p!.zoneId, p!.coord);
    },
  };
}

test("SFE1 the star rises, trails, twinkles and rests on the ghost; no new shader program", async ({ page }) => {
  test.slow();
  const run = await sendWith(page);
  await expect
    .poll(() => readSendGhostMesh(page), { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS })
    .toMatchObject({ key: run.ghost, visible: true });
  await expect.poll(() => readProgramCount(page)).not.toBeNull();
  const programsBefore = (await readProgramCount(page))!;
  expect(await run.send()).toBe(run.ghost);
  await expectWorldAfterRelease(page);
  const motion = await readStarMotionLog(page);
  expectInOrder(motion, [FLIGHT, SWING, REST]);
  expect(motion).not.toContain(MOVE);
  expect(maxOf(await readStarMotionLog(page, "data-star-trail"))).toBeGreaterThanOrEqual(1);
  expect(maxOf(await readStarMotionLog(page, "data-star-sparkles"))).toBeGreaterThanOrEqual(1);
  expect(await readStarMotionLog(page, "data-star-moves")).toEqual(["0"]);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "false");
  await expect.poll(async () => (await readSendGhostMesh(page)).key).toBe(run.ghost);
  expect(await readProgramCount(page)).toBe(programsBefore);
});

test("SFE2 a server move inside zone 6 bumps the star to its final slot", async ({ page }) => {
  test.slow();
  const run = await sendWith(page, (sent) => ({ zoneId: OPEN_ZONE, coord: otherSlot(sent) }));
  const moved = await run.send();
  expect(moved).not.toBe(run.ghost);
  await expectWorldAfterRelease(page);
  expectInOrder(await readStarMotionLog(page), [FLIGHT, MOVE, SWING, REST]);
  expect(maxOf(await readStarMotionLog(page, "data-star-moves"))).toBe(1);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "true");
  await expect(page.locator("[data-new-year-scene]")).toHaveAttribute("data-sky-zone-count", String(OPEN_ZONE));
  await expect.poll(async () => (await readSendGhostMesh(page)).key, { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS }).toBe(moved);
});

test("SFE3 a server move to a new zone 7 grows the sky and the camera follows the star", async ({ page }) => {
  test.slow();
  const run = await sendWith(page, (sent) => ({ zoneId: NEXT_ZONE, coord: sent }));
  const moved = await run.send();
  expect(parseSendGhost(moved).zone).toBe(NEXT_ZONE);
  await expectWorldAfterRelease(page);
  expect(await readStarMotionLog(page, "data-sky-zone-count")).toContain(String(NEXT_ZONE));
  expect(await readStarMotionLog(page, "data-sky-current-zone")).toContain(String(NEXT_ZONE));
  expect(await readStarMotionLog(page, "data-send-zone")).toContain(String(NEXT_ZONE));
  expectInOrder(await readStarMotionLog(page), [FLIGHT, MOVE, SWING, REST]);
  await expect(root(page)).toHaveAttribute("data-ritual-bumped", "true");
  await expect(page.locator("[data-new-year-scene]")).toHaveAttribute("data-sky-zone-count", String(NEXT_ZONE));
  await expect.poll(async () => (await readSendGhostMesh(page)).key, { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS }).toBe(moved);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("SFE4 (F) a server move under reduced motion is instant: no flight, move or twinkle; no trail; a static sparkle", async ({ page }) => {
    test.slow();
    const run = await sendWith(page, (sent) => ({ zoneId: OPEN_ZONE, coord: otherSlot(sent) }));
    await expect(root(page)).toHaveAttribute("data-reduced-motion", "true");
    const moved = await run.send();
    await expectWorldAfterRelease(page);
    const log = await readStarMotionLog(page);
    for (const p of [FLIGHT, MOVE, SWING]) expect(log).not.toContain(p);
    expect(log).toContain(REST);
    expect(maxOf(await readStarMotionLog(page, "data-star-trail"))).toBe(0);
    await expect.poll(async () => maxOf(await readStarMotionLog(page, "data-star-sparkles"))).toBeGreaterThanOrEqual(1);
    await expect.poll(async () => (await readSendGhostMesh(page)).key, { timeout: E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS }).toBe(moved);
  });
});
