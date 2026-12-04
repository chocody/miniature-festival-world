import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH, CHRISTMAS_E2E_FIRST_BAND } from "../fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_FIND_MY_BAND,
  CHRISTMAS_E2E_ORNAMENT_IDS_KEY,
  makeChristmasFindMyBandBody,
} from "../fixtures/christmasFindMyFixtures";
import { CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX } from "../fixtures/christmasOrnamentFixtures";
import { routeChristmasWorld, waitForChristmasEvent } from "./christmas";
import { seedChristmasOwnBands } from "./christmasNavigator";
import { E2E_PINNED_TIER_URL } from "./sceneProbe";

/** MFW-111 e2e helpers: the 12-band tree with this device's ornament in band 2, and where that ornament is on screen. */

const SCENE = "[data-christmas-scene]";
const BAND_COUNT = 12; // = CHRISTMAS_E2E_BAND_COUNT

/** Seeds this device's band-2 ornament, routes the 12-band tree (every band full) and opens it at the newest band. */
export async function openChristmasTreeForFindMy(page: Page): Promise<void> {
  await seedChristmasOwnBands(page, [CHRISTMAS_E2E_FIND_MY_BAND]);
  await routeChristmasWorld(page, { bandCount: BAND_COUNT });
  // Registered later, so it wins over the empty-band route of routeChristmasWorld.
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) return route.fallback();
      return route.fulfill({ json: makeChristmasFindMyBandBody(zone) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`${SCENE}[data-tree-band-count="${BAND_COUNT}"]`)).toBeVisible();
}

export interface OrnamentProjection {
  /** First basis column length of the instance / the sibling's (same design): the mark's size-up. */
  readonly scaleRatio: number;
  /** The instance translation projects strictly inside the scene section. */
  readonly inView: boolean;
  /** The ornament's outward normal points toward the camera. */
  readonly facing: boolean;
  /** The topmost element at that point is the scene's canvas (inside the section, no button or HUD over it): a tap reaches the tree. */
  readonly hit: boolean;
  readonly x: number;
  readonly y: number;
}

interface ProbeVector {
  set(x: number, y: number, z: number): ProbeVector;
  applyMatrix4(m: unknown): ProbeVector;
  project(camera: unknown): ProbeVector;
  x: number;
  y: number;
  z: number;
}
interface ProbeMesh {
  name: string;
  count?: number;
  userData: Record<string, unknown>;
  matrixWorld: unknown;
  instanceMatrix?: { array: ArrayLike<number> };
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeMesh) => void): void } | null;
    camera: { position: ProbeVector & { clone(): ProbeVector } } | null;
  };
}

/** Browser side (three is not importable here): where `creationId`'s instance is on screen, relative to `siblingId`'s size. Null before a render or when either id is not drawn. */
export function readOrnamentProjection(page: Page, creationId: string, siblingId: string): Promise<OrnamentProjection | null> {
  return page.evaluate(
    ({ id, sibling, prefix, idsKey, sceneSelector }) => {
      const probe = (window as unknown as ProbeWindow).__mfwProbe;
      const section = document.querySelector(sceneSelector);
      if (!probe?.scene || !probe.camera || !section) return null;
      const camera = probe.camera;
      let mine: { m: ArrayLike<number>; k: number; world: unknown } | null = null;
      let ref: { m: ArrayLike<number>; k: number } | null = null;
      probe.scene.traverse((o) => {
        if (!o.name.startsWith(prefix) || !o.instanceMatrix) return;
        const ids = o.userData[idsKey];
        if (!Array.isArray(ids)) return;
        const count = Math.min(o.count ?? 0, ids.length);
        for (let i = 0; i < count; i++) {
          if (ids[i] === id) mine = { m: o.instanceMatrix.array, k: i * 16, world: o.matrixWorld };
          else if (ids[i] === sibling) ref = { m: o.instanceMatrix.array, k: i * 16 };
        }
      });
      const a = mine as { m: ArrayLike<number>; k: number; world: unknown } | null;
      const b = ref as { m: ArrayLike<number>; k: number } | null;
      if (a === null || b === null) return null;
      const { m, k } = a;
      const scaleRatio = Math.hypot(m[k], m[k + 1], m[k + 2]) / Math.hypot(b.m[b.k], b.m[b.k + 1], b.m[b.k + 2]);
      const tx = m[k + 12];
      const ty = m[k + 13];
      const tz = m[k + 14];
      const facing = m[k + 8] * (camera.position.x - tx) + m[k + 9] * (camera.position.y - ty) + m[k + 10] * (camera.position.z - tz) > 0;
      const p = camera.position.clone().set(tx, ty, tz).applyMatrix4(a.world).project(camera);
      const rect = section.getBoundingClientRect();
      const x = rect.left + ((p.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - p.y) / 2) * rect.height;
      const inView = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
      const top = inView ? document.elementFromPoint(x, y) : null;
      // Stricter than "inside the section and not a button": the canvas itself is the topmost element (no HUD overlay on it).
      const hit = top instanceof HTMLCanvasElement && section.contains(top);
      return { scaleRatio, inView, facing, hit, x, y };
    },
    { id: creationId, sibling: siblingId, prefix: CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX, idsKey: CHRISTMAS_E2E_ORNAMENT_IDS_KEY, sceneSelector: SCENE },
  );
}
