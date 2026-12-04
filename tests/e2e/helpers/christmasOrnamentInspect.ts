import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH, CHRISTMAS_E2E_EVENT_ID, CHRISTMAS_E2E_FIRST_BAND, CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY } from "../fixtures/christmasFixtures";
import {
  CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY,
  CHRISTMAS_E2E_ORNAMENT_IDS_KEY,
  CHRISTMAS_E2E_ORNAMENT_TAP_SEPARATION_PX,
  CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY,
  CHRISTMAS_E2E_PRIVATE_WISH_PATH,
  E2E_PRIVATE_WISH,
  makeChristmasInspectBandBody,
} from "../fixtures/christmasInspectFixtures";
import { CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX } from "../fixtures/christmasOrnamentFixtures";
import { e2eOwnerToken } from "../fixtures/createCreationFixtures";
import { routeChristmasWorld, waitForChristmasEvent } from "./christmas";
import { waitForOrnaments } from "./christmasOrnaments";
import { E2E_PINNED_TIER_URL, installSceneProbe } from "./sceneProbe";
import { forceTier } from "./stage";

/** MFW-112 e2e helpers: the 12-band tree with open wishes on every ornament, ornament screen points, ownership and the reveal mock. */

const SCENE = "[data-christmas-scene]";
const BAND_COUNT = 12; // = CHRISTMAS_E2E_BAND_COUNT
const NEWEST_BAND = BAND_COUNT;
const HIGH = { memory: 8, cores: 8, bands: "12,11,10", lod: "medium" } as const;
const OWNERSHIP_DAYS = 30;
const DAY_MS = 86_400_000;

export type LightPreset = "DAY" | "NIGHT";

export interface InspectTree {
  /** Ids served with a closed public wish; read at request time (add, then reload). */
  readonly closedIds: Set<string>;
}

/** HIGH tier (pinned), the light preset, the 12-band tree with every band full of open-wish ornaments, the ornaments loaded. */
export async function openInspectTree(page: Page, preset?: LightPreset): Promise<InspectTree> {
  const closedIds = new Set<string>();
  await installSceneProbe(page);
  await forceTier(page, HIGH.memory, HIGH.cores);
  if (preset) {
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY, preset] as const);
  }
  await routeChristmasWorld(page, { bandCount: BAND_COUNT });
  // Registered later, so it wins over the empty-band route of routeChristmasWorld.
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (!Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) return route.fallback();
      return route.fulfill({ json: makeChristmasInspectBandBody(zone, closedIds) });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForInspectTree(page);
  return { closedIds };
}

/** The world view of the newest band with the HIGH ornament bands loaded (after a goto or a reload). */
export async function waitForInspectTree(page: Page): Promise<void> {
  await waitForChristmasEvent(page);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await expect(page.locator(`${SCENE}[data-tree-band-count="${BAND_COUNT}"]`)).toBeVisible();
  await expect(page.locator(SCENE)).toHaveAttribute("data-quality-tier", "HIGH");
  await waitForOrnaments(page, { bands: HIGH.bands, lod: HIGH.lod });
}

export interface OrnamentPoint {
  readonly x: number;
  readonly y: number;
  /** cos of the angle between the ornament's outward normal and the direction to the camera (1 = facing the camera). */
  readonly facing: number;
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
interface ProbeWindowInspect {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeMesh) => void): void } | null;
    camera: { position: { clone(): ProbeVector }; getWorldDirection(target: ProbeVector): ProbeVector } | null;
  };
}

interface AllPoints {
  readonly points: { id: string; x: number; y: number; facing: number; onCanvas: boolean }[];
}

/** Every ornament instance of the rendered batches as a screen point (browser side; three is not importable here). */
function readAllOrnamentPoints(page: Page): Promise<AllPoints | null> {
  return page.evaluate(
    ({ prefix, idsKey }) => {
      const probe = (window as unknown as ProbeWindowInspect).__mfwProbe;
      const canvas = document.querySelector("canvas");
      if (!probe || !probe.scene || !probe.camera || !canvas) return null;
      const camera = probe.camera;
      const rect = canvas.getBoundingClientRect();
      const view = camera.getWorldDirection(camera.position.clone());
      const v = camera.position.clone();
      const points: { id: string; x: number; y: number; facing: number; onCanvas: boolean }[] = [];
      probe.scene.traverse((o) => {
        if (!o.name.startsWith(prefix) || !o.instanceMatrix) return;
        const ids = o.userData[idsKey];
        if (!Array.isArray(ids)) return;
        const m = o.instanceMatrix.array;
        const count = Math.min(o.count ?? 0, ids.length);
        for (let i = 0; i < count; i++) {
          const k = i * 16;
          const nLen = Math.hypot(m[k + 8], m[k + 9], m[k + 10]) || 1;
          const facing = -(m[k + 8] * view.x + m[k + 9] * view.y + m[k + 10] * view.z) / nLen;
          const p = v.set(m[k + 12], m[k + 13], m[k + 14]).applyMatrix4(o.matrixWorld).project(camera);
          const x = rect.left + ((p.x + 1) / 2) * rect.width;
          const y = rect.top + ((1 - p.y) / 2) * rect.height;
          const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
          points.push({ id: String(ids[i]), x, y, facing, onCanvas: inside && document.elementFromPoint(x, y) === canvas });
        }
      });
      return { points };
    },
    { prefix: CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX, idsKey: CHRISTMAS_E2E_ORNAMENT_IDS_KEY },
  );
}

/** Screen point of one ornament (its instance translation, like the bubble anchor) and how much it faces the camera. */
export async function readOrnamentPoint(page: Page, id: string): Promise<OrnamentPoint | null> {
  const all = await readAllOrnamentPoints(page);
  const p = all?.points.find((q) => q.id === id);
  return p ? { x: p.x, y: p.y, facing: p.facing } : null;
}

/** Front-facing ornaments (facing > 0.5) of the newest band, tappable on the canvas and at least the tap separation from every other ornament. */
export async function frontOrnamentIds(page: Page, count: number): Promise<string[]> {
  let found: string[] = [];
  await expect
    .poll(async () => {
      const all = await readAllOrnamentPoints(page);
      if (all === null) return 0;
      const ofBand = (id: string) => id.slice(-12, -8) === NEWEST_BAND.toString(16).padStart(4, "0");
      found = all.points
        .filter((p) => p.facing > 0.5 && p.onCanvas && ofBand(p.id))
        .filter((p) => all.points.every((q) => q === p || Math.hypot(q.x - p.x, q.y - p.y) >= CHRISTMAS_E2E_ORNAMENT_TAP_SEPARATION_PX))
        .map((p) => p.id)
        .slice(0, count);
      return found.length;
    })
    .toBe(count);
  return found;
}

/** Before the app boots: this device lists `id` as its own christmas creation (vault entry) and holds an owner token. */
export async function seedOwnership(page: Page, id: string, zoneId: number = NEWEST_BAND): Promise<void> {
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
      eventId: CHRISTMAS_E2E_EVENT_ID,
      zone: zoneId,
      days: OWNERSHIP_DAYS,
      dayMs: DAY_MS,
      ownerToken: token,
    },
  );
}

export interface PrivateWishMock {
  /** Every POST body sent to the reveal path (parsed JSON). */
  readonly bodies: Record<string, unknown>[];
  /** Every request URL seen by the page (to prove the token never appears in a URL). */
  readonly urls: string[];
}

/** POST /api/private-wish → { wishText: E2E_PRIVATE_WISH } for `id` ({ wishText: null } otherwise); records bodies and all request URLs. */
export async function mockPrivateWish(page: Page, id: string): Promise<PrivateWishMock> {
  const mock: PrivateWishMock = { bodies: [], urls: [] };
  page.on("request", (request) => mock.urls.push(request.url()));
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_PRIVATE_WISH_PATH,
    (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      mock.bodies.push(body);
      return route.fulfill({ json: { wishText: body.creationId === id ? E2E_PRIVATE_WISH : null } });
    },
  );
  return mock;
}

/** One evaluate: the bubble card's bottom centre, or null when absent / hidden. */
export function readBubbleBox(page: Page): Promise<{ cx: number; bottom: number } | null> {
  return page.evaluate(() => {
    const card = document.querySelector('[data-testid="wish-bubble"]');
    if (!(card instanceof HTMLElement)) return null;
    const outer = card.parentElement;
    if (!outer || outer.style.visibility !== "visible") return null;
    const r = card.getBoundingClientRect();
    return { cx: r.left + r.width / 2, bottom: r.bottom };
  });
}
