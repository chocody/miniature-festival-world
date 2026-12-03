import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH, CHRISTMAS_E2E_FIRST_BAND } from "../fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_FPS_SAMPLE_MS,
  CHRISTMAS_E2E_FPS_WARMUP_MS,
  CHRISTMAS_E2E_ORNAMENT_BANDS_KEY,
  CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX,
  CHRISTMAS_E2E_ORNAMENT_DESIGNS,
  CHRISTMAS_E2E_ORNAMENT_LOD_KEY,
  CHRISTMAS_E2E_ORNAMENT_SOURCE_KEY,
  CHRISTMAS_E2E_ORNAMENTS_GROUP_NAME,
  CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS,
  makeChristmasFullBandBody,
} from "../fixtures/christmasOrnamentFixtures";
import { CHRISTMAS_E2E_NAV_UP } from "./christmasNavigator";
import { routeChristmasWorld, waitForChristmasEvent } from "./christmas";
import { E2E_PINNED_TIER_URL } from "./sceneProbe";

/** MFW-104 e2e helpers: the 12-band tree with every band full of ornaments, the ornament batches, render FPS and travel. */

const SCENE = "[data-christmas-scene]";
const BAND_COUNT = 12; // the L16 12-band fixture (= CHRISTMAS_E2E_BAND_COUNT)

/** Browser-side structural types (three is not importable from the test runner). */
interface ProbeObject {
  name: string;
  visible: boolean;
  count?: number;
  userData: Record<string, unknown>;
}
interface ProbeScene {
  traverse(visit: (object: ProbeObject) => void): void;
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: ProbeScene | null;
    camera: unknown;
    renderer: { render(scene: ProbeScene, camera: unknown): unknown } | null;
  };
}

export interface OrnamentBatchState {
  readonly name: string;
  readonly count: number;
  readonly visible: boolean;
  readonly source: string | null;
  readonly lod: string | null;
}
export interface OrnamentState {
  readonly bands: string | null;
  readonly batches: OrnamentBatchState[];
}

/** Opens the Christmas tree with 12 bands, each band served full (one ornament per slot, the six designs cycling). */
export async function openChristmasTreeWithOrnaments(page: Page): Promise<void> {
  await routeChristmasWorld(page, { bandCount: BAND_COUNT });
  // Registered later, so it wins over the empty-band route of routeChristmasWorld.
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) return route.fallback();
      return route.fulfill({ json: makeChristmasFullBandBody(zone) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`${SCENE}[data-tree-band-count="${BAND_COUNT}"]`)).toBeVisible();
}

/** The ornament group's bands and every ornament batch in the rendered scene (null bands before the first render). */
export async function readOrnamentState(page: Page): Promise<OrnamentState> {
  return page.evaluate(
    ({ group, prefix, bandsKey, sourceKey, lodKey }) => {
      const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
      const state = { bands: null as string | null, batches: [] as OrnamentBatchState[] };
      if (!scene) return state;
      scene.traverse((o) => {
        if (o.name === group) state.bands = String(o.userData[bandsKey] ?? "");
        else if (o.name.startsWith(prefix)) {
          const source = o.userData[sourceKey];
          const lod = o.userData[lodKey];
          state.batches.push({
            name: o.name,
            count: o.count ?? 0,
            visible: o.visible,
            source: typeof source === "string" ? source : null,
            lod: typeof lod === "string" ? lod : null,
          });
        }
      });
      return state;
    },
    {
      group: CHRISTMAS_E2E_ORNAMENTS_GROUP_NAME,
      prefix: CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX,
      bandsKey: CHRISTMAS_E2E_ORNAMENT_BANDS_KEY,
      sourceKey: CHRISTMAS_E2E_ORNAMENT_SOURCE_KEY,
      lodKey: CHRISTMAS_E2E_ORNAMENT_LOD_KEY,
    },
  );
}

/** Polls until the ornament bands match and all six batches hold instances of the owner-made models at `lod`. */
export async function waitForOrnaments(page: Page, want: { readonly bands: string; readonly lod: string }): Promise<OrnamentState> {
  await expect
    .poll(
      async () => {
        const s = await readOrnamentState(page);
        const ready = s.batches.filter((b) => b.count > 0 && b.source === "glb" && b.lod === want.lod).length;
        return { bands: s.bands, ready };
      },
      { timeout: CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS },
    )
    .toEqual({ bands: want.bands, ready: CHRISTMAS_E2E_ORNAMENT_DESIGNS.length });
  return readOrnamentState(page);
}

/**
 * Render FPS of the current scene: one rAF loop that renders the scene every frame (the demand frameloop would otherwise
 * idle). The first WARMUP ms are ignored; returns frames × 1000 / elapsed over SAMPLE ms.
 */
export async function measureRenderFps(page: Page): Promise<number> {
  return page.evaluate(
    ({ warmupMs, sampleMs }) =>
      new Promise<number>((resolve, reject) => {
        const probe = (window as unknown as ProbeWindow).__mfwProbe;
        if (!probe?.renderer || !probe.scene || !probe.camera) {
          reject(new Error("scene probe has no renderer / scene / camera"));
          return;
        }
        const { renderer, scene, camera } = probe;
        const start = performance.now();
        let sampleStart = -1;
        let frames = 0;
        const tick = (now: number) => {
          renderer.render(scene, camera);
          if (now - start < warmupMs) {
            requestAnimationFrame(tick);
            return;
          }
          if (sampleStart < 0) {
            sampleStart = now;
            requestAnimationFrame(tick);
            return;
          }
          frames += 1;
          const elapsed = now - sampleStart;
          if (elapsed >= sampleMs) resolve((frames * 1000) / elapsed);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { warmupMs: CHRISTMAS_E2E_FPS_WARMUP_MS, sampleMs: CHRISTMAS_E2E_FPS_SAMPLE_MS },
  );
}

/** Travels up with the vertical ZoneNavigator ▲ button (MFW-110), one band at a time, until the current band is `band`. */
export async function travelUpToBand(page: Page, band: number): Promise<void> {
  const scene = page.locator(SCENE);
  const up = page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP });
  let current = Number(await scene.getAttribute("data-tree-current-band"));
  while (current > band) {
    await up.click();
    await expect(scene).toHaveAttribute("data-tree-current-band", String(current - 1));
    current -= 1;
  }
}
