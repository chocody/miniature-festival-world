import { expect, type Page, type Route } from "@playwright/test";
import {
  CHRISTMAS_E2E_CREATIONS_PATH,
  CHRISTMAS_E2E_FIRST_BAND,
  CHRISTMAS_E2E_ZONES_PATH,
  makeChristmasBandBody,
  makeChristmasDirectoryBody,
} from "../fixtures/christmasFixtures";
import { CHRISTMAS_E2E_RISE_GROUP_NAME } from "../fixtures/christmasGrowthFixtures";
import { waitForChristmasEvent } from "./christmas";
import { E2E_PINNED_TIER_URL } from "./sceneProbe";

/*
 * MFW-109 (backlog 16.23) e2e helpers: a Christmas directory whose band count the test can raise, with one directory reply held
 * back so the test reads the scene right before the growth lands. Never imports src/.
 */

export interface GrowingDirectory {
  /** The band count every later directory reply returns. */
  setCount(n: number): void;
  /** Holds the next directory GET until releaseParked(). */
  parkNext(): void;
  /** Resolves once the held directory GET has arrived. */
  waitForParked(): Promise<void>;
  /** Answers the held directory GET with the current count. */
  releaseParked(): Promise<void>;
}

/** Opens the Christmas tree with `initialCount` bands; the directory count can then grow. */
export async function openGrowingChristmasTree(page: Page, initialCount: number): Promise<GrowingDirectory> {
  let count = initialCount;
  let parkRequested = false;
  let parked: Route | null = null;
  let onParked: (() => void) | null = null;
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_ZONES_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (parkRequested) {
        parkRequested = false;
        parked = route;
        onParked?.();
        return;
      }
      return route.fulfill({ json: makeChristmasDirectoryBody(count) });
    },
  );
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) {
        return route.fulfill({ status: 400, json: { error: "invalid_query", field: "zone" } });
      }
      return route.fulfill({ json: makeChristmasBandBody(zone) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`[data-christmas-scene][data-tree-band-count="${initialCount}"]`)).toBeVisible();
  return {
    setCount(n: number) {
      count = n;
    },
    parkNext() {
      parkRequested = true;
    },
    waitForParked() {
      if (parked !== null) return Promise.resolve();
      return new Promise<void>((resolve) => {
        onParked = () => {
          onParked = null;
          resolve();
        };
      });
    },
    async releaseParked() {
      const route = parked as Route | null;
      parked = null;
      if (route === null) throw new Error("no parked directory request");
      await route.fulfill({ json: makeChristmasDirectoryBody(count) });
    },
  };
}

interface RiseObject {
  name: string;
  position: { y: number };
}
interface SamplerWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: RiseObject) => void): void } | null };
  __mfwRiseSampler?: { samples: number[]; running: boolean };
}

/** Starts a rAF loop recording position.y of the tree's rise group every browser frame. */
export async function startRiseSampler(page: Page, groupName: string = CHRISTMAS_E2E_RISE_GROUP_NAME): Promise<void> {
  await page.evaluate((name) => {
    const w = window as unknown as SamplerWindow;
    const sampler = { samples: [] as number[], running: true };
    w.__mfwRiseSampler = sampler;
    let group: RiseObject | null = null;
    const tick = () => {
      if (!sampler.running) return;
      if (group === null) {
        w.__mfwProbe?.scene?.traverse((o) => {
          if (group === null && o.name === name) group = o;
        });
      }
      const found = group as RiseObject | null;
      if (found !== null) sampler.samples.push(found.position.y);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, groupName);
}

/** The samples recorded so far (the sampler keeps running). */
export async function readRiseSamples(page: Page): Promise<number[]> {
  return page.evaluate(() => [...((window as unknown as SamplerWindow).__mfwRiseSampler?.samples ?? [])]);
}

/** Stops the sampler and returns its samples. */
export async function stopRiseSampler(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const sampler = (window as unknown as SamplerWindow).__mfwRiseSampler;
    if (!sampler) return [];
    sampler.running = false;
    return [...sampler.samples];
  });
}
