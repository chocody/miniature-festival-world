import type { Page } from "@playwright/test";
import { CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX } from "../fixtures/christmasOrnamentFixtures";
import { CHRISTMAS_E2E_TREE_LIGHT_NAMES } from "../fixtures/christmasTreeLightFixtures";
import type { ScreenPoint } from "./sceneProbe";

/** MFW-169 e2e helpers: the bulbs' state and a point on the bare tree body. Test only; never imports src/. */

interface ProbeObject {
  name: string;
  count?: number;
  geometry?: { attributes: Record<string, { array: ArrayLike<number> }> };
  material?: { uniforms?: Record<string, { value: unknown }> };
  __r3f?: { root?: { getState(): R3FState } };
}
interface R3FState {
  pointer: { clone(): { set(x: number, y: number): void } };
  raycaster: {
    setFromCamera(ndc: unknown, camera: unknown): void;
    intersectObjects(objects: unknown[], recursive: boolean): { distance: number; object: ProbeObject }[];
  };
  internal: { interaction: unknown[] };
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: ProbeObject) => void): void } | null; camera: unknown; renderer: { info: { render: { frame: number } } } | null };
}

export interface TreeLightState {
  readonly bulbs: number;
  readonly wire: number;
  readonly lit: number;
  /** Largest extra light of any bulb (0 without a wave). */
  readonly boost: number;
}

export async function readTreeLights(page: Page): Promise<TreeLightState | null> {
  return page.evaluate((names) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    const out = { bulbs: 0, wire: 0, lit: -1, boost: 0 };
    scene.traverse((o) => {
      if (o.name === names.wire) out.wire = o.count ?? 0;
      if (o.name !== names.bulbs) return;
      out.bulbs = o.count ?? 0;
      out.lit = Number(o.material?.uniforms?.uLit.value);
      const boost = o.geometry?.attributes.aBoost.array ?? [];
      for (let i = 0; i < out.bulbs; i++) out.boost = Math.max(out.boost, boost[i]);
    });
    return out;
  }, CHRISTMAS_E2E_TREE_LIGHT_NAMES);
}

/** Frames the renderer has drawn so far (NaN before the first). */
export function readRenderedFrames(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as ProbeWindow).__mfwProbe?.renderer?.info.render.frame ?? Number.NaN);
}

/** A canvas point whose first hit is the tree's skirt and whose ray meets no ornament; the one nearest the canvas centre. */
export async function locateBareTree(page: Page): Promise<ScreenPoint | null> {
  return page.evaluate((ornamentPrefix) => {
    const probe = (window as unknown as ProbeWindow).__mfwProbe;
    const canvas = document.querySelector("canvas");
    if (!probe?.scene || !canvas) return null;
    let state: R3FState | null = null;
    probe.scene.traverse((o) => {
      state ??= o.__r3f?.root?.getState() ?? null;
    });
    if (state === null) return null;
    const { pointer, raycaster, internal } = state as R3FState;
    const rect = canvas.getBoundingClientRect();
    const ndc = pointer.clone();
    let best: { x: number; y: number; d: number } | null = null;
    for (let gy = -0.8; gy <= 0.8; gy += 0.05) {
      for (let gx = -0.8; gx <= 0.8; gx += 0.05) {
        const x = rect.left + ((gx + 1) / 2) * rect.width;
        const y = rect.top + ((1 - gy) / 2) * rect.height;
        if (document.elementFromPoint(x, y) !== canvas) continue;
        ndc.set(gx, gy);
        raycaster.setFromCamera(ndc, probe.camera);
        const hits = raycaster.intersectObjects(internal.interaction, false).sort((a, b) => a.distance - b.distance);
        if (hits[0]?.object.name !== "christmas-tree-skirt" || hits.some((h) => h.object.name.startsWith(ornamentPrefix))) continue;
        const d = Math.hypot(gx, gy);
        if (best === null || d < (best as { d: number }).d) best = { x, y, d };
      }
    }
    return best === null ? null : { x: (best as ScreenPoint).x, y: (best as ScreenPoint).y };
  }, CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX);
}
