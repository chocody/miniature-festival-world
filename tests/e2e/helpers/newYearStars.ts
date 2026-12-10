import { expect, type Page } from "@playwright/test";
import {
  E2E_NEW_YEAR_STAR_BATCH_PREFIX,
  E2E_NEW_YEAR_STAR_LOD_KEY,
  E2E_NEW_YEAR_STAR_SOURCE_KEY,
  E2E_NEW_YEAR_STAR_ZONES_KEY,
  E2E_NEW_YEAR_STARS_GROUP_NAME,
  E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS,
} from "../fixtures/newYearStarFixtures";
import { NEW_YEAR_E2E_STAR_DESIGNS } from "../fixtures/newYearFixtures";
import { routeNewYearSky, waitForNewYearEvent } from "./newYear";
import { NEW_YEAR_E2E_SKY_MAX_STROKES, NEW_YEAR_E2E_SKY_STROKE_PX, skyStroke } from "./newYearSkyCamera";
import { E2E_PINNED_TIER_URL, installSceneProbe, readRenderInfo } from "./sceneProbe";
import { forceTier } from "./stage";

/** MFW-138 e2e helpers: the 6-zone New Year sky with chosen zones full of stars, the star batches and travel up the sky. */

const SCENE = "[data-new-year-scene]";
/** The L17 6-zone sky directory (= NEW_YEAR_E2E_ZONE_COUNT). */
const ZONE_COUNT = 6;

/** Device memory / cores that the profiler maps to each forced tier (as the other specs). */
const TIER_DEVICE: Readonly<Record<"HIGH" | "LOW", readonly [number, number]>> = { HIGH: [8, 8], LOW: [2, 2] };

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Browser-side structural types (three is not importable from the test runner). */
interface ProbeObject {
  name: string;
  count?: number;
  userData: Record<string, unknown>;
  instanceMatrix?: { array: ArrayLike<number> };
}
interface ProbeScene {
  traverse(visit: (object: ProbeObject) => void): void;
}
interface ProbeWindow {
  __mfwProbe?: { scene: ProbeScene | null };
}

export interface StarBatchState {
  readonly name: string;
  readonly count: number;
  readonly source: string | null;
  readonly lod: string | null;
  /** instanceMatrix.array[0] (the first star's x scale) when count > 0, else null. */
  readonly scale0: number | null;
}
export interface StarState {
  readonly zones: string | null;
  readonly batches: StarBatchState[];
}

/**
 * The steps of openNewYearSky (6 zones, SHARED_WORLD_EXPLORE, a pinned tier, the scene probe) with `fullZoneIds` served full of
 * stars (one per slot, the three designs cycling). Resolves once a frame has been drawn. Call before any other goto.
 */
export async function openNewYearStarSky(
  page: Page,
  options: {
    readonly tier: "HIGH" | "LOW";
    readonly fullZoneIds: readonly number[];
    readonly partialZones?: Readonly<Record<number, number>>;
  },
): Promise<void> {
  const [memory, cores] = TIER_DEVICE[options.tier];
  await forceTier(page, memory, cores);
  await installSceneProbe(page);
  await routeNewYearSky(page, { zoneCount: ZONE_COUNT, fullZoneIds: options.fullZoneIds, partialZones: options.partialZones });
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForNewYearEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  const scene = page.locator(`${SCENE}[data-sky-zone-count="${ZONE_COUNT}"]`);
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("data-quality-tier", options.tier);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}

/** The star group's zones and every star batch in the rendered scene (null zones before the first render). */
export async function readStarState(page: Page): Promise<StarState> {
  return page.evaluate(
    ({ group, prefix, zonesKey, sourceKey, lodKey }) => {
      const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
      const state = { zones: null as string | null, batches: [] as StarBatchState[] };
      if (!scene) return state;
      scene.traverse((o) => {
        if (o.name === group) state.zones = String(o.userData[zonesKey] ?? "");
        else if (o.name.startsWith(prefix)) {
          const source = o.userData[sourceKey];
          const lod = o.userData[lodKey];
          const count = o.count ?? 0;
          state.batches.push({
            name: o.name,
            count,
            source: typeof source === "string" ? source : null,
            lod: typeof lod === "string" ? lod : null,
            scale0: count > 0 && o.instanceMatrix ? o.instanceMatrix.array[0] : null,
          });
        }
      });
      return state;
    },
    {
      group: E2E_NEW_YEAR_STARS_GROUP_NAME,
      prefix: E2E_NEW_YEAR_STAR_BATCH_PREFIX,
      zonesKey: E2E_NEW_YEAR_STAR_ZONES_KEY,
      sourceKey: E2E_NEW_YEAR_STAR_SOURCE_KEY,
      lodKey: E2E_NEW_YEAR_STAR_LOD_KEY,
    },
  );
}

/** Polls until the star zones match and all three batches hold stars drawn with their design body at `lod`. */
export async function waitForStars(page: Page, want: { readonly zones: string; readonly lod: string }): Promise<StarState> {
  await expect
    .poll(
      async () => {
        const s = await readStarState(page);
        const ready = s.batches.filter((b) => b.count > 0 && b.source === "body" && b.lod === want.lod).length;
        return { zones: s.zones, ready };
      },
      { timeout: E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS },
    )
    .toEqual({ zones: want.zones, ready: NEW_YEAR_E2E_STAR_DESIGNS.length });
  return readStarState(page);
}

/** Travels up the sky with vertical strokes, one zone at a time, until `data-sky-current-zone` is `zone`. */
export async function travelSkyUpToZone(page: Page, zone: number): Promise<void> {
  const scene = page.locator(SCENE);
  let current = Number(await scene.getAttribute("data-sky-current-zone"));
  while (current > zone) {
    let strokes = 0;
    let next = current;
    while (next === current) {
      if (strokes >= NEW_YEAR_E2E_SKY_MAX_STROKES) throw new Error(`no zone change after ${strokes} strokes from zone ${current}`);
      await skyStroke(page, 0, NEW_YEAR_E2E_SKY_STROKE_PX);
      await twoFrames(page);
      await twoFrames(page);
      strokes += 1;
      next = Number(await scene.getAttribute("data-sky-current-zone"));
    }
    current = next;
  }
  await expect(scene).toHaveAttribute("data-sky-current-zone", String(zone));
}
