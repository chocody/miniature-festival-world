import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "../fixtures/christmasFixtures";
import { CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX } from "../fixtures/christmasOrnamentFixtures";
import { CHRISTMAS_E2E_VILLAGE_NAMES } from "../fixtures/christmasVillageFixtures";
import {
  CHRISTMAS_E2E_GROUND_NAME,
  CHRISTMAS_E2E_PROP_TAP_PREFIX,
  CHRISTMAS_E2E_VILLAGE_TAP_PREFIXES,
} from "../fixtures/christmasVillageTapFixtures";
import { openChristmasTree } from "./christmas";
import { installSceneProbe, readRenderInfo, sceneObjectVisible, type ScreenPoint } from "./sceneProbe";
import { forceTier } from "./stage";

/*
 * MFW-114: open the Christmas plaza in WORLD_EXPLORE and find tappable village targets on screen. Test only; never imports src/.
 */

const SCENE = "[data-christmas-scene]";
const BANDS = 12;
/** HIGH (deviceMemory, cores), as in christmas-village.spec.ts. */
const HIGH_DEVICE = [8, 8] as const;
/** Test-only: the prop GLBs load after the tier is decided; SwiftShader CI is slow. */
const PROPS_TIMEOUT_MS = 20_000;
const GROUND_GRID = { from: 0.05, to: 0.95, step: 0.025 } as const;
/** Test-only: samples (px) around a projected proxy centre; within the 44 px touch disc of the smallest proxy (the lamp). */
const PROXY_DISC = { radiusPx: 20, stepPx: 4 } as const;

export type VillageLightPreset = "DAY" | "NIGHT";

export const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** As openVillage in christmas-village.spec.ts (HIGH pinned, 12 bands, the village shown), plus WORLD_EXPLORE. */
export async function openVillageTaps(page: Page, preset: VillageLightPreset): Promise<void> {
  await installSceneProbe(page);
  await forceTier(page, HIGH_DEVICE[0], HIGH_DEVICE[1]);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  await openChristmasTree(page, BANDS);
  const scene = page.locator(SCENE);
  await expect(scene).toHaveAttribute("data-quality-tier", "HIGH");
  await expect(scene).toHaveAttribute("data-light-preset", preset);
  await expect(scene).toHaveAttribute("data-interaction-mode", "WORLD_EXPLORE");
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.root), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.snowmen), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(() => sceneObjectVisible(page, CHRISTMAS_E2E_VILLAGE_NAMES.giftPile), { timeout: PROPS_TIMEOUT_MS }).toBe(true);
  await expect.poll(async () => (await readRenderInfo(page))?.calls ?? 0).toBeGreaterThan(0);
  await twoFrames(page);
}

export interface VillageTargets {
  readonly house: ScreenPoint | null;
  readonly tree: ScreenPoint | null;
  readonly lamp: ScreenPoint | null;
  readonly ground: ScreenPoint | null;
}

/** Browser-side structural types (three / R3F are not importable from the test runner). */
interface Vec3 {
  clone(): Vec3;
  project(camera: unknown): Vec3;
  x: number;
  y: number;
}
interface SceneObject {
  name: string;
  getWorldPosition(target: Vec3): Vec3;
  __r3f?: { root?: { getState(): R3FState } };
}
interface R3FState {
  pointer: { clone(): { set(x: number, y: number): void } };
  raycaster: {
    setFromCamera(ndc: unknown, camera: unknown): void;
    intersectObjects(objects: unknown[], recursive: boolean): { distance: number; object: SceneObject; point?: { z: number } }[];
  };
  internal: { interaction: unknown[] };
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: SceneObject) => void): void } | null; camera: { position: Vec3 } | null };
}

/**
 * Screen points (client px) of one house, pine, lamp proxy and one empty-ground point, each verified like the app resolves a tap:
 * a proxy point is its projected centre (or the nearest point of its touch disc) on the canvas whose first hit is that proxy, with no
 * ornament batch further along the ray (the proxy would defer to it); the ground point's first hit is the snow ground and its ray hits no prop tap proxy.
 */
export async function locateVillageTargets(page: Page): Promise<VillageTargets> {
  return locateVillageTargetsIn(page, { canvasSelector: "canvas", groundName: CHRISTMAS_E2E_GROUND_NAME });
}

/**
 * MFW-166: the same search on any plaza scene: the canvas to search, the name of its ground (the New Year ground tap disc) and the
 * name prefixes a prop proxy and the ground defer to further along the ray (the New Year pads and "2027"). The ornament check never
 * matches outside Christmas (no ornament batches there).
 */
export async function locateVillageTargetsIn(
  page: Page,
  scene: {
    readonly canvasSelector: string;
    readonly groundName: string;
    readonly deferPrefixes?: readonly string[];
    /** The ground takes a tap only where its hit point's world z is at least this (the New Year sky plane); absent = anywhere. */
    readonly groundMinZ?: number;
  },
): Promise<VillageTargets> {
  return page.evaluate(
    ({ prefixes, propPrefix, ornamentPrefix, deferPrefixes, groundName, groundMinZ, grid, disc, canvasSelector }) => {
      const defers = (name: string) => deferPrefixes.some((p) => name.startsWith(p));
      const none = { house: null, tree: null, lamp: null, ground: null };
      const probe = (window as unknown as ProbeWindow).__mfwProbe;
      const canvas = document.querySelector(canvasSelector);
      if (!probe || !probe.scene || !probe.camera || !canvas) return none;
      const scene = probe.scene;
      const camera = probe.camera;
      let root: { getState(): R3FState } | null = null;
      scene.traverse((o) => {
        if (root === null && o.__r3f?.root) root = o.__r3f.root;
      });
      if (root === null) return none;
      const state = (root as { getState(): R3FState }).getState();
      const rect = canvas.getBoundingClientRect();
      const ndc = state.pointer.clone();
      const hitsAt = (x: number, y: number) => {
        ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
        state.raycaster.setFromCamera(ndc, camera);
        return state.raycaster.intersectObjects(state.internal.interaction, false).sort((a, b) => a.distance - b.distance);
      };
      const reachable = (x: number, y: number): boolean =>
        x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom && document.elementFromPoint(x, y) === canvas;
      const toClient = (o: SceneObject) => {
        const p = o.getWorldPosition(camera.position.clone()).project(camera);
        return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      };
      const takesTap = (name: string, x: number, y: number): boolean => {
        if (!reachable(x, y)) return false;
        const hits = hitsAt(x, y);
        const first = hits[0];
        if (!first || first.object.name !== name) return false;
        return !hits.some((h) => (h.object.name.startsWith(ornamentPrefix) || defers(h.object.name)) && h.distance > first.distance);
      };
      // The projected centre first; else the nearest sample of the proxy's disc (at the phone framing some lamp centres sit just off
      // the canvas or behind a pine proxy while the rest of their touch disc is tappable). Every point is verified by the raycast.
      const proxyPoint = (prefix: string) => {
        let found: { x: number; y: number; d: number } | null = null;
        scene.traverse((o) => {
          if (!o.name.startsWith(prefix)) return;
          const c = toClient(o);
          for (let dy = -disc.radiusPx; dy <= disc.radiusPx; dy += disc.stepPx) {
            for (let dx = -disc.radiusPx; dx <= disc.radiusPx; dx += disc.stepPx) {
              const d = Math.hypot(dx, dy);
              if (d > disc.radiusPx || (found !== null && d >= found.d)) continue;
              if (takesTap(o.name, c.x + dx, c.y + dy)) found = { x: c.x + dx, y: c.y + dy, d };
            }
          }
        });
        return found === null ? null : { x: (found as { x: number }).x, y: (found as { y: number }).y };
      };
      let ground: { x: number; y: number } | null = null;
      for (let gy = grid.from; gy <= grid.to && ground === null; gy += grid.step) {
        for (let gx = grid.from; gx <= grid.to && ground === null; gx += grid.step) {
          const x = rect.left + gx * rect.width;
          const y = rect.top + gy * rect.height;
          if (!reachable(x, y)) continue;
          const hits = hitsAt(x, y);
          const clear = !hits.some((h) => h.object.name.startsWith(propPrefix) || defers(h.object.name));
          const inFront = groundMinZ === null || (hits[0]?.point?.z ?? Number.NEGATIVE_INFINITY) >= groundMinZ;
          if (hits[0]?.object.name === groundName && clear && inFront) ground = { x, y };
        }
      }
      return { house: proxyPoint(prefixes.house), tree: proxyPoint(prefixes.tree), lamp: proxyPoint(prefixes.lamp), ground };
    },
    {
      prefixes: CHRISTMAS_E2E_VILLAGE_TAP_PREFIXES,
      propPrefix: CHRISTMAS_E2E_PROP_TAP_PREFIX,
      ornamentPrefix: CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX,
      deferPrefixes: scene.deferPrefixes ?? [],
      groundMinZ: scene.groundMinZ ?? null,
      groundName: scene.groundName,
      grid: GROUND_GRID,
      disc: PROXY_DISC,
      canvasSelector: scene.canvasSelector,
    },
  );
}
