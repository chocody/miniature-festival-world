import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY, CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY } from "../fixtures/christmasInspectFixtures";
import { e2eOwnerToken } from "../fixtures/createCreationFixtures";
import {
  NEW_YEAR_E2E_CREATIONS_PATH,
  NEW_YEAR_E2E_EVENT_ID,
  NEW_YEAR_E2E_FIRST_ZONE,
  NEW_YEAR_E2E_SLOT_TABLE,
  NEW_YEAR_E2E_SLOT_UV_DENOMINATOR,
} from "../fixtures/newYearFixtures";
import { E2E_NEW_YEAR_STAR_BATCH_PREFIX, E2E_NEW_YEAR_STAR_VIEWS } from "../fixtures/newYearStarFixtures";
import { NEW_YEAR_E2E_INSPECT_MIN_V, NEW_YEAR_E2E_STAR_IDS_KEY, makeNewYearInspectZoneBody } from "../fixtures/newYearStarInspectFixtures";
import { routeNewYearSky, waitForNewYearEvent } from "./newYear";
import { E2E_PINNED_TIER_URL, installSceneProbe } from "./sceneProbe";
import { forceTier } from "./stage";
import { waitForStars } from "./newYearStars";

/** MFW-145 e2e helpers: the 6-zone sky with open wishes on the stars of zones 4-6, star screen points, ownership and the tap. */

const SCENE = "[data-new-year-scene]";
const ZONE_COUNT = 6;
const NEWEST_ZONE = 6;
const INSPECT_ZONES = [4, 5, 6] as const;
const HIGH = { memory: 8, cores: 8 } as const;
const OWNERSHIP_DAYS = 30;
const DAY_MS = 86_400_000;
const ID_NUMBER_DIGITS = 12;
const SLOT_STRIDE = 1000; // = ITEM_ID_ZONE_STRIDE of newYearE2eItemId

/** Zone and slot of a fixture star id (newYearE2eItemId(zone, slot) = zone × 1000 + slot in the last 12 digits). */
export function starIdParts(id: string): { zone: number; slot: number } {
  const n = Number(id.slice(-ID_NUMBER_DIGITS));
  return { zone: Math.floor(n / SLOT_STRIDE), slot: n % SLOT_STRIDE };
}

export interface InspectSky {
  /** Ids served with a closed public wish; read at request time (add, then reload). */
  readonly closedIds: Set<string>;
}

/** HIGH tier, the 6-zone sky with open wishes on every star of zones 4-6, the stars (zones 6, 5, 4) drawn at the medium LOD. */
export async function openStarInspectSky(page: Page): Promise<InspectSky> {
  const closedIds = new Set<string>();
  await forceTier(page, HIGH.memory, HIGH.cores);
  await installSceneProbe(page);
  await routeNewYearSky(page, { zoneCount: ZONE_COUNT, fullZoneIds: [] });
  // Registered later, so it wins over the route of routeNewYearSky for the inspect zones.
  await page.route(
    (url) => url.pathname === NEW_YEAR_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < NEW_YEAR_E2E_FIRST_ZONE || !(INSPECT_ZONES as readonly number[]).includes(zone)) return route.fallback();
      return route.fulfill({ json: makeNewYearInspectZoneBody(zone, closedIds) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForStarInspectSky(page);
  return { closedIds };
}

/** The world view of the newest zone with the HIGH star window drawn (after a goto or a reload). */
export async function waitForStarInspectSky(page: Page): Promise<void> {
  await waitForNewYearEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`${SCENE}[data-sky-zone-count="${ZONE_COUNT}"]`)).toBeVisible();
  await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", "HIGH");
  await waitForStars(page, { zones: E2E_NEW_YEAR_STAR_VIEWS.HIGH.newest, lod: E2E_NEW_YEAR_STAR_VIEWS.HIGH.lod });
}

export interface StarPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** Inside the canvas and the topmost element there is the canvas (no HUD over it): a tap reaches the scene. */
  readonly onCanvas: boolean;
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
    camera: { position: { clone(): ProbeVector } } | null;
  };
}

/** Every drawn star instance as a screen point (browser side; three is not importable here). */
export function readStarPoints(page: Page): Promise<StarPoint[]> {
  return page.evaluate(
    ({ prefix, idsKey }) => {
      const probe = (window as unknown as ProbeWindow).__mfwProbe;
      const canvas = document.querySelector("canvas");
      const out: { id: string; x: number; y: number; onCanvas: boolean }[] = [];
      if (!probe || !probe.scene || !probe.camera || !canvas) return out;
      const camera = probe.camera;
      const rect = canvas.getBoundingClientRect();
      const v = camera.position.clone();
      probe.scene.traverse((o) => {
        if (!o.name.startsWith(prefix) || !o.instanceMatrix) return;
        const ids = o.userData[idsKey];
        if (!Array.isArray(ids)) return;
        const m = o.instanceMatrix.array;
        const count = Math.min(o.count ?? 0, ids.length);
        for (let i = 0; i < count; i++) {
          const k = i * 16;
          const p = v.set(m[k + 12], m[k + 13], m[k + 14]).applyMatrix4(o.matrixWorld).project(camera);
          const x = rect.left + ((p.x + 1) / 2) * rect.width;
          const y = rect.top + ((1 - p.y) / 2) * rect.height;
          const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
          out.push({ id: String(ids[i]), x, y, onCanvas: inside && document.elementFromPoint(x, y) === canvas });
        }
      });
      return out;
    },
    { prefix: E2E_NEW_YEAR_STAR_BATCH_PREFIX, idsKey: NEW_YEAR_E2E_STAR_IDS_KEY },
  );
}

/** Polls for `n` stars of the newest zone, at or above NEW_YEAR_E2E_INSPECT_MIN_V, on the canvas; returns their ids. */
export async function pickStarIds(page: Page, n: number): Promise<string[]> {
  let found: string[] = [];
  await expect
    .poll(async () => {
      const points = await readStarPoints(page);
      found = points
        .filter((p) => {
          const parts = starIdParts(p.id);
          return p.onCanvas && parts.zone === NEWEST_ZONE && NEW_YEAR_E2E_SLOT_TABLE[parts.slot][1] / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR >= NEW_YEAR_E2E_INSPECT_MIN_V;
        })
        .map((p) => p.id)
        .slice(0, n);
      return found.length;
    })
    .toBe(n);
  return found;
}

/** Before the app boots: this device lists `id` as its own new_year creation (vault entry) and holds an owner token. */
export async function seedStarOwnership(page: Page, id: string, zoneId: number): Promise<void> {
  const token = e2eOwnerToken();
  await page.addInitScript(
    ({ vaultKey, tokenKey, entryId, eventId, zone, days, dayMs, ownerToken }) => {
      const now = Date.now();
      const entry = {
        id: entryId,
        eventId,
        zoneId: zone,
        createdAt: new Date(now - 3_600_000).toISOString(),
        expiresAt: new Date(now + days * dayMs).toISOString(),
      };
      localStorage.setItem(vaultKey, JSON.stringify([entry]));
      localStorage.setItem(tokenKey, ownerToken);
    },
    {
      vaultKey: CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY,
      tokenKey: CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY,
      entryId: id,
      eventId: NEW_YEAR_E2E_EVENT_ID,
      zone: zoneId,
      days: OWNERSHIP_DAYS,
      dayMs: DAY_MS,
      ownerToken: token,
    },
  );
}

export interface StarProjection {
  /** The star's translation projects strictly inside the scene section. */
  readonly inView: boolean;
  /** The topmost element at that point is the scene's canvas (no HUD over it): a tap reaches the sky. */
  readonly hit: boolean;
}

/** Where `id`'s star is on screen; null before a render or when it is not drawn. */
export function readStarProjection(page: Page, id: string): Promise<StarProjection | null> {
  return page.evaluate(
    ({ id, prefix, idsKey, sceneSelector }) => {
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
        for (let i = 0; i < count; i++) if (ids[i] === id) found = { m: o.instanceMatrix.array, k: i * 16, world: o.matrixWorld };
      });
      const f = found as { m: ArrayLike<number>; k: number; world: unknown } | null;
      if (f === null) return null;
      const p = camera.position.clone().set(f.m[f.k + 12], f.m[f.k + 13], f.m[f.k + 14]).applyMatrix4(f.world).project(camera);
      const rect = section.getBoundingClientRect();
      const x = rect.left + ((p.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - p.y) / 2) * rect.height;
      const inView = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
      const top = inView ? document.elementFromPoint(x, y) : null;
      return { inView, hit: top instanceof HTMLCanvasElement && section.contains(top) };
    },
    { id, prefix: E2E_NEW_YEAR_STAR_BATCH_PREFIX, idsKey: NEW_YEAR_E2E_STAR_IDS_KEY, sceneSelector: SCENE },
  );
}

/** Taps the star's screen point; returns the point. */
export async function tapStar(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = (await readStarPoints(page)).find((p) => p.id === id);
  expect(at, `star ${id} on screen`).toBeDefined();
  await page.touchscreen.tap(at!.x, at!.y);
  return { x: at!.x, y: at!.y };
}
