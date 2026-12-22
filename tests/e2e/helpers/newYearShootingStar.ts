import { expect, type Page } from "@playwright/test";
import {
  NEW_YEAR_E2E_CREATIONS_PATH,
  newYearE2eItemId,
} from "../fixtures/newYearFixtures";
import {
  E2E_SHOOTING_STAR_BUTTON_NAME,
  E2E_SHOOTING_STAR_CROSS_MS,
  E2E_SHOOTING_STAR_NAME,
} from "../fixtures/newYearShootingStarFixtures";
import { makeNewYearInspectZoneBody, newYearInspectWish } from "../fixtures/newYearStarInspectFixtures";
import { openNewYearShowAt } from "./newYearShow";

/** MFW-176 e2e helpers: a sky whose only open wish is far from the loaded zones, on Playwright's clock, and the star in it. */
export const SKY_SCENE = "[data-new-year-scene]";
const ZONES = 6;
/** Zones 6, 5 and 4 load with the page. */
export const STAR_WISH = { zone: 2, slot: 27 } as const;
export const STAR_WISH_ID = newYearE2eItemId(STAR_WISH.zone, STAR_WISH.slot);
export const STAR_WISH_TEXT = newYearInspectWish(STAR_WISH.slot);
export const BEFORE_MIDNIGHT = "2026-12-28T10:00:00.000Z";
export const AFTER_MIDNIGHT = "2026-12-31T17:20:00.000Z";
/** The clock stops here; from then on only runFor moves it. */
const PAUSE_AFTER_MS = 60_000;
const STEP_MS = 200;
export const FLIGHT_STEP_MS = 50;

export interface ShootingStarSkyOptions {
  readonly size: { readonly width: number; readonly height: number };
  readonly time?: string;
  /** Default HIGH. Its stars twinkle, so it always draws; LOW is still. */
  readonly tier?: "HIGH" | "LOW";
  /** Default: only STAR_WISH_ID is open. */
  readonly openIds?: ReadonlySet<string>;
}

/** Opens the sky with the clock stopped. Returns the live list of zones asked for since. */
export async function openShootingStarSky(page: Page, o: ShootingStarSkyOptions): Promise<number[]> {
  await page.setViewportSize(o.size);
  const time = o.time ?? BEFORE_MIDNIGHT;
  const open = o.openIds ?? new Set([STAR_WISH_ID]);
  // The first star comes 15 s at the earliest: stop the clock well before that.
  await openNewYearShowAt(page, time, { zoneCount: ZONES, tier: o.tier ?? "HIGH" });
  const requested: number[] = [];
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_CREATIONS_PATH,
    (route) => {
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      requested.push(zone);
      const body = makeNewYearInspectZoneBody(zone);
      return route.fulfill({ json: { ...body, items: body.items.map((x) => (open.has(x.id) ? x : { ...x, publicWishText: null })) } });
    },
  );
  await page.clock.pauseAt(new Date(Date.parse(time) + PAUSE_AFTER_MS));
  return requested;
}

export const starPhase = (page: Page) => page.locator(SKY_SCENE).getAttribute("data-shooting-star");

/** Runs the clock until a star crosses, at most `withinMs`; returns how long that took. */
export async function waitForShootingStar(page: Page, withinMs: number): Promise<number> {
  let waited = 0;
  while ((await starPhase(page)) !== "crossing") {
    expect(waited, "a shooting star came").toBeLessThanOrEqual(withinMs);
    await page.clock.fastForward(STEP_MS); // one frame a step, not twelve
    waited += STEP_MS;
  }
  await page.clock.runFor(FLIGHT_STEP_MS); // its first frames
  return waited;
}

export interface CrossingStar {
  /** Client px of the head now, and all along its way. */
  readonly head: { readonly x: number; readonly y: number };
  readonly way: readonly { readonly x: number; readonly y: number }[];
}

export async function readCrossing(page: Page): Promise<CrossingStar> {
  return page.evaluate(
    ({ scene, crossMs }) => {
      const el = document.querySelector<HTMLElement>(scene)!;
      const [x0, y0, dx, dy, bow, since] = el.dataset.shootingStarPath!.split(" ").map(Number);
      const rect = el.getBoundingClientRect();
      const at = (u: number) => ({ x: rect.left + x0 + dx * u, y: rect.top + y0 + dy * u - 4 * bow * u * (1 - u) });
      return { head: at((Date.now() - since) / crossMs), way: Array.from({ length: 21 }, (_, i) => at(i / 20)) };
    },
    { scene: SKY_SCENE, crossMs: E2E_SHOOTING_STAR_CROSS_MS },
  );
}

interface ProbeWindow {
  __mfwProbe?: { scene: { getObjectByName(name: string): { visible: boolean } | undefined } | null };
}
export const isStarDrawn = (page: Page) =>
  page.evaluate((name) => (window as unknown as ProbeWindow).__mfwProbe?.scene?.getObjectByName(name)?.visible ?? false, E2E_SHOOTING_STAR_NAME);

/** The next pick tries STAR_WISH.zone first: Math.random is scripted for that one `event` (one swap of the pick's shuffle). */
export const steerStarPick = (page: Page, event: "pointerup" | "click") =>
  page.evaluate(
    ({ type, swapAt }) => {
      const real = Math.random;
      let calls = 0;
      window.addEventListener(type, () => void (Math.random = () => (calls++ === swapAt ? 0 : 0.999_999)), { capture: true, once: true });
      window.addEventListener(type, () => void (Math.random = real), { once: true });
    },
    { type: event, swapAt: ZONES - STAR_WISH.zone },
  );

export const starButton = (page: Page) => page.getByRole("button", { name: E2E_SHOOTING_STAR_BUTTON_NAME });
export const starWish = (page: Page) => page.getByTestId("shooting-star-wish");
