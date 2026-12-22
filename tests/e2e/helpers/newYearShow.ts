import { expect, type Page, type TestInfo } from "@playwright/test";
import { NEW_YEAR_E2E_TIME_PATH } from "../fixtures/newYearFixtures";
import { E2E_SCENE_FIREWORKS_NAME } from "../fixtures/newYearPlazaFxFixtures";
import { openNewYearPlaza, type NewYearPlazaTier } from "./newYearScene";

/** MFW-148, MFW-177: the midnight show, real or replayed, on Playwright's clock. */
const HUD = '[data-testid="new-year-countdown"]';
const STARS_PER_ZONE = 30;

/**
 * Opens the plaza with the page's fake clock at `time`; GET /api/time answers with that clock, so the countdown follows it. `starsPerZone`
 * wish stars per zone.
 */
export async function openNewYearShowAt(page: Page, time: string, options: { zoneCount: number; tier: NewYearPlazaTier }): Promise<void> {
  await page.clock.install({ time: new Date(time) });
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_TIME_PATH,
    async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, json: { now: await page.evaluate(() => new Date().toISOString()) } });
    },
  );
  await openNewYearPlaza(page, { ...options, starsPerZone: STARS_PER_ZONE });
  await expect(page.getByTestId("loading-screen")).toHaveCount(0, { timeout: 25_000 });
  await expect(page.locator(HUD)).toHaveAttribute("data-countdown-synced", "true");
}

interface ProbeObject {
  name: string;
  visible: boolean;
  count: number;
  instanceMatrix: { array: ArrayLike<number> };
  matrixWorld: { elements: number[] };
}
interface ProbeVector {
  set(x: number, y: number, z: number): ProbeVector;
  applyMatrix4(m: unknown): ProbeVector;
  project(camera: unknown): ProbeVector;
  x: number;
  y: number;
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeObject) => void): void } | null;
    camera: { position: { clone(): ProbeVector } } | null;
    renderer: { info: { render: { frame: number } } } | null;
  };
}

/** The drawn firework dots: how many, and the part of them on the screen; `frame` counts the frames drawn so far. */
export async function readFireworks(page: Page): Promise<{ dots: number; onScreen: number; frame: number; sum: number }> {
  return page.evaluate((name) => {
    const probe = (window as unknown as ProbeWindow).__mfwProbe;
    const out = { dots: 0, onScreen: 0, frame: probe?.renderer?.info.render.frame ?? -1, sum: 0 };
    const camera = probe?.camera;
    if (!probe?.scene || !camera) return out;
    const v = camera.position.clone();
    probe.scene.traverse((o) => {
      if (o.name !== name || !o.visible) return;
      out.dots = o.count;
      for (let i = 0; i < o.count; i++) {
        const m = o.instanceMatrix.array;
        out.sum += m[16 * i] + m[16 * i + 12] + m[16 * i + 13];
        v.set(m[16 * i + 12], m[16 * i + 13], m[16 * i + 14]).applyMatrix4(o.matrixWorld).project(camera);
        if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) out.onScreen += 1;
      }
    });
    return out;
  }, E2E_SCENE_FIREWORKS_NAME);
}

const SKIP_STEP_MS = 100;
/** Lets the page's clock pass `ms` with about ten frames a second instead of sixty: a long wait on HIGH otherwise draws hundreds of frames. */
export async function passTime(page: Page, ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= SKIP_STEP_MS) await page.clock.fastForward(Math.min(left, SKIP_STEP_MS));
}

/** A screenshot for the owner's review, with every CSS transition at its end. */
export async function shootNewYear(page: Page, testInfo: TestInfo, file: string): Promise<void> {
  await page.evaluate(() => document.getAnimations().forEach((a) => a instanceof CSSTransition && a.finish()));
  const path = testInfo.outputPath(file);
  await page.screenshot({ path });
  await testInfo.attach(file, { path, contentType: "image/png" });
}
