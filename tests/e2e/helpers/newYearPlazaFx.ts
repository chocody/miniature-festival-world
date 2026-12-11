import { expect, type Page } from "@playwright/test";
import { E2E_NEW_YEAR_SCENE_OBJECT_NAMES } from "../fixtures/newYearSceneFixtures";
import { CHRISTMAS_E2E_PROP_TAP_PREFIX } from "../fixtures/christmasVillageTapFixtures";
import { E2E_NEW_YEAR_LAUNCHPAD_COUNT, E2E_NEW_YEAR_PLAZA_FX_NAMES } from "../fixtures/newYearPlazaFxFixtures";
import type { ScreenPoint } from "./sceneProbe";

/*
 * MFW-149: find the New Year launchpad and sculpture tap proxies on screen and read the sculpture glow. Test only; literals only,
 * never imports src/.
 */

const SCENE = "[data-new-year-scene]";
/** Test-only: samples (px) around a projected proxy centre; within the 44 px touch disc of a pad proxy. */
const PROXY_DISC = { radiusPx: 20, stepPx: 4 } as const;

export interface NewYearFxTargets {
  /** One point per pad (index 0 = leftmost), or null when no sample of its disc takes the tap. */
  readonly pads: (ScreenPoint | null)[];
  readonly sculpture: ScreenPoint | null;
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
  material?: { emissiveIntensity?: number };
  __r3f?: { root?: { getState(): R3FState } };
}
interface R3FState {
  pointer: { clone(): { set(x: number, y: number): void } };
  raycaster: {
    setFromCamera(ndc: unknown, camera: unknown): void;
    intersectObjects(objects: unknown[], recursive: boolean): { distance: number; object: SceneObject }[];
  };
  internal: { interaction: unknown[] };
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: SceneObject) => void): void } | null; camera: { position: Vec3 } | null };
}

/**
 * Screen points (client px) of each pad proxy and of the sculpture proxy, verified like the app resolves a tap (as proxyPoint in
 * christmasVillageTaps.ts): the projected centre, else the nearest sample of the touch disc, on the canvas, whose first hit is that
 * proxy (village prop proxies and the ground disc in front defer to it, MFW-166). The scene must be in WORLD_EXPLORE (the proxies
 * are mounted only then).
 */
export async function locateNewYearFxTargets(page: Page): Promise<NewYearFxTargets> {
  await expect(page.locator(SCENE)).toHaveAttribute("data-interaction-mode", "WORLD_EXPLORE");
  return page.evaluate(
    ({ names, padCount, disc }) => {
      const pads: ({ x: number; y: number } | null)[] = Array.from({ length: padCount }, () => null);
      const none = { pads, sculpture: null };
      const probe = (window as unknown as ProbeWindow).__mfwProbe;
      const canvas = document.querySelector("[data-new-year-scene] canvas");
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
      const firstHit = (x: number, y: number) => {
        ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
        state.raycaster.setFromCamera(ndc, camera);
        const hits = state.raycaster.intersectObjects(state.internal.interaction, false).sort((a, b) => a.distance - b.distance);
        // MFW-166: a village prop proxy or the ground disc in front defers to a pad or the "2027" further along the ray.
        return hits.find((h) => !h.object.name.startsWith(names.propTapPrefix) && h.object.name !== names.groundTap)?.object.name ?? null;
      };
      const reachable = (x: number, y: number): boolean =>
        x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom && document.elementFromPoint(x, y) === canvas;
      const toClient = (o: SceneObject) => {
        const p = o.getWorldPosition(camera.position.clone()).project(camera);
        return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      };
      const proxyPoint = (name: string) => {
        let found: { x: number; y: number; d: number } | null = null;
        scene.traverse((o) => {
          if (o.name !== name) return;
          const c = toClient(o);
          for (let dy = -disc.radiusPx; dy <= disc.radiusPx; dy += disc.stepPx) {
            for (let dx = -disc.radiusPx; dx <= disc.radiusPx; dx += disc.stepPx) {
              const d = Math.hypot(dx, dy);
              if (d > disc.radiusPx || (found !== null && d >= found.d)) continue;
              if (reachable(c.x + dx, c.y + dy) && firstHit(c.x + dx, c.y + dy) === name) found = { x: c.x + dx, y: c.y + dy, d };
            }
          }
        });
        return found === null ? null : { x: (found as { x: number }).x, y: (found as { y: number }).y };
      };
      for (let i = 0; i < padCount; i++) pads[i] = proxyPoint(`${names.launchpadTapPrefix}${i}`);
      return { pads, sculpture: proxyPoint(names.sculptureTap) };
    },
    { names: { ...E2E_NEW_YEAR_PLAZA_FX_NAMES, propTapPrefix: CHRISTMAS_E2E_PROP_TAP_PREFIX }, padCount: E2E_NEW_YEAR_LAUNCHPAD_COUNT, disc: PROXY_DISC },
  );
}

/** The clay "2027" material's emissiveIntensity (the sculpture glow), or null when the mesh is not in the scene. */
export async function readSculptureEmissiveIntensity(page: Page): Promise<number | null> {
  return page.evaluate((name) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    let value: number | null = null;
    scene.traverse((o) => {
      if (o.name === name && typeof o.material?.emissiveIntensity === "number") value = o.material.emissiveIntensity;
    });
    return value;
  }, E2E_NEW_YEAR_SCENE_OBJECT_NAMES.sculpture);
}
