import type { Page } from "@playwright/test";
import { E2E_MY_CREATIONS_STORAGE_KEY } from "../fixtures/findMyFixtures";
import { newYearE2eItemId } from "../fixtures/newYearFixtures";
import { E2E_NEW_YEAR_STAR_BATCH_PREFIX, E2E_NEW_YEAR_STAR_REST_SCALE } from "../fixtures/newYearStarFixtures";
import { E2E_NEW_YEAR_STAR_IDS_KEY } from "../fixtures/newYearFindMyFixtures";

/** MFW-144 e2e helpers: this device's own stars in the vault and where a drawn star is on screen. No src/ imports. */

const SCENE = "[data-new-year-scene]";

/** Before goto: seeds this device's vault with one New Year star per entry (only when the key is absent). */
export async function seedNewYearOwnStars(page: Page, stars: readonly { readonly zoneId: number; readonly slot: number }[]): Promise<void> {
  const entries = stars.map((s) => ({ id: newYearE2eItemId(s.zoneId, s.slot), zoneId: s.zoneId }));
  await page.addInitScript(
    ([key, list]) => {
      if (localStorage.getItem(key) !== null) return;
      const now = Date.now();
      const rows = list.map((e) => ({
        id: e.id,
        eventId: "new_year",
        zoneId: e.zoneId,
        createdAt: new Date(now - 3_600_000).toISOString(),
        expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
      }));
      localStorage.setItem(key, JSON.stringify(rows));
    },
    [E2E_MY_CREATIONS_STORAGE_KEY, entries] as const,
  );
}

export interface FoundStar {
  /** The star's translation projects strictly inside the scene section. */
  readonly inView: boolean;
  /** The topmost element at that point is the scene's canvas (no button or HUD over it): a tap reaches the sky. */
  readonly hit: boolean;
  /** The first basis column length of the instance over the rest scale: the mark's size-up (1 unmarked). */
  readonly markRatio: number;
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

/** Browser side (three is not importable here): where star `id` is on screen and how big. Null before a render or when it is not drawn. */
export function readFoundStar(page: Page, id: string): Promise<FoundStar | null> {
  return page.evaluate(
    ({ target, prefix, idsKey, sceneSelector, rest }) => {
      const probe = (window as unknown as ProbeWindow).__mfwProbe;
      const section = document.querySelector(sceneSelector);
      if (!probe?.scene || !probe.camera || !section) return null;
      const camera = probe.camera;
      let found: { m: ArrayLike<number>; k: number; world: unknown } | null = null;
      probe.scene.traverse((o) => {
        if (!o.name.startsWith(prefix) || !o.instanceMatrix) return;
        const ids = o.userData[idsKey];
        if (!Array.isArray(ids)) return;
        const count = Math.min(o.count ?? 0, ids.length);
        for (let i = 0; i < count; i++) if (ids[i] === target) found = { m: o.instanceMatrix.array, k: i * 16, world: o.matrixWorld };
      });
      const hit = found as { m: ArrayLike<number>; k: number; world: unknown } | null;
      if (hit === null) return null;
      const { m, k } = hit;
      const markRatio = Math.hypot(m[k], m[k + 1], m[k + 2]) / rest;
      const p = camera.position.clone().set(m[k + 12], m[k + 13], m[k + 14]).applyMatrix4(hit.world).project(camera);
      const rect = section.getBoundingClientRect();
      const x = rect.left + ((p.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - p.y) / 2) * rect.height;
      const inView = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
      const top = inView ? document.elementFromPoint(x, y) : null;
      return { inView, hit: top instanceof HTMLCanvasElement && section.contains(top), markRatio, x, y };
    },
    { target: id, prefix: E2E_NEW_YEAR_STAR_BATCH_PREFIX, idsKey: E2E_NEW_YEAR_STAR_IDS_KEY, sceneSelector: SCENE, rest: E2E_NEW_YEAR_STAR_REST_SCALE },
  );
}
