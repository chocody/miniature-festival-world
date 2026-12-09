import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_HANG_MESH_NAME, CHRISTMAS_E2E_HANG_SLOT_KEY } from "../fixtures/christmasHangFixtures";
import { E2E_CHRISTMAS_START_CREATE_LABEL } from "../fixtures/landingFixtures";
import { E2E_CHRISTMAS_NEXT, E2E_CHRISTMAS_WISH_TEXT_LABEL } from "../fixtures/rateLimitFixtures";
import { CLEAN_WISH } from "../fixtures/wishCopy";
import { waitForChristmasEvent } from "./christmas";

/*
 * MFW-108 hang-flight e2e helpers. Never imports src/ (the literals are pinned in tests/unit/christmas-hang-e2e-fixtures.test.ts).
 * toChristmasRitual / waitForHangGhost are copies of the locals in christmas-hang.spec.ts (that spec stays untouched). The 3D state
 * is read from DOM attributes and the scene probe (installSceneProbe), never from the camera animation.
 */

const SCENE = "[data-christmas-scene]";
const root = (page: Page) => page.locator("[data-flow-state]");
const scene = (page: Page) => page.locator(SCENE);

/** Land in the world, start, customise, wish → RITUAL_RELEASE. */
export async function toChristmasRitual(page: Page, url = "/"): Promise<void> {
  await page.goto(url);
  await waitForChristmasEvent(page);
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await page.getByRole("button", { name: E2E_CHRISTMAS_START_CREATE_LABEL, exact: true }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await page.getByRole("textbox", { name: E2E_CHRISTMAS_WISH_TEXT_LABEL }).fill(CLEAN_WISH);
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
}

/** Technical (test only): two ghost reads this far apart that agree mean the camera is at rest (no flight re-picks it). */
const GHOST_STABLE_GAP_MS = 500;

/** Polls the DOM until hang mode shows `band` and a ghost that two reads GHOST_STABLE_GAP_MS apart agree on; returns the ghost key. */
export async function waitForHangGhost(page: Page, band: number): Promise<string> {
  await expect(scene(page)).toHaveAttribute("data-hang-band", String(band));
  await expect(scene(page)).toHaveAttribute("data-hang-ghost", /^\d+\|[\d.e+-]+\|[\d.e+-]+$/);
  let stable = "";
  await expect
    .poll(async () => {
      const a = await scene(page).getAttribute("data-hang-ghost");
      await page.waitForTimeout(GHOST_STABLE_GAP_MS);
      const b = await scene(page).getAttribute("data-hang-ghost");
      stable = a !== null && a === b ? a : "";
      return stable !== "";
    })
    .toBe(true);
  return stable;
}

/** A slot key (treeSlotKey) → the cylindrical coord it names. */
export function parseSlotKey(key: string): { mode: "CYLINDRICAL_SURFACE"; tierId: number; angleDeg: number; heightRatio: number } {
  const [tierId, angleDeg, heightRatio] = key.split("|").map(Number);
  return { mode: "CYLINDRICAL_SURFACE", tierId, angleDeg, heightRatio };
}

/** = treeSlotKey(coord). */
export function slotKeyOf(coord: { tierId: unknown; angleDeg: unknown; heightRatio: unknown }): string {
  return `${String(coord.tierId)}|${String(coord.angleDeg)}|${String(coord.heightRatio)}`;
}

/** Browser-side structural types (three is not importable from the test runner). */
interface Vec3 {
  x: number;
  y: number;
  z: number;
  clone(): Vec3;
  set(x: number, y: number, z: number): Vec3;
  applyMatrix4(m: unknown): Vec3;
  project(camera: unknown): Vec3;
}
interface ProbeObject {
  name: string;
  count?: number;
  userData: Record<string, unknown>;
  matrixWorld?: unknown;
  instanceMatrix?: { array: ArrayLike<number> };
}
interface HangProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: ProbeObject) => void): void } | null; camera: { position: Vec3 } | null };
  __mfwHangLog?: HangLogEntry[];
  __mfwHangFrames?: HangFrameEntry[];
}

/** The hang mesh's slot key (userData) when it draws one instance; null when hidden or absent. */
export async function readHangMeshSlot(page: Page): Promise<string | null> {
  return page.evaluate(
    ({ name, slotKey }) => {
      let slot: string | null = null;
      (window as unknown as HangProbeWindow).__mfwProbe?.scene?.traverse((o) => {
        if (slot !== null || o.name !== name || (o.count ?? 0) < 1) return;
        const s = o.userData[slotKey];
        if (typeof s === "string") slot = s;
      });
      return slot;
    },
    { name: CHRISTMAS_E2E_HANG_MESH_NAME, slotKey: CHRISTMAS_E2E_HANG_SLOT_KEY },
  );
}

/** Instance 0 of the hang mesh (its translation × matrixWorld) projected with the probe camera lies inside the view (|NDC| ≤ 1). */
export async function hangMeshInView(page: Page): Promise<boolean> {
  return page.evaluate((name) => {
    const probe = (window as unknown as HangProbeWindow).__mfwProbe;
    const camera = probe?.camera;
    let inView = false;
    probe?.scene?.traverse((o) => {
      if (inView || !camera || o.name !== name || (o.count ?? 0) < 1 || !o.instanceMatrix || !o.matrixWorld) return;
      const m = o.instanceMatrix.array;
      const v = camera.position.clone().set(m[12], m[13], m[14]).applyMatrix4(o.matrixWorld).project(camera);
      inView = Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
    });
    return inView;
  }, CHRISTMAS_E2E_HANG_MESH_NAME);
}

export interface HangLogEntry {
  readonly attr: string;
  readonly value: string | null;
}

/**
 * Starts a MutationObserver on the scene section that logs every change of data-hang-motion (plus the moves / sparkles counters and
 * the hang / tree band attributes, which a server move to a new band changes); read it with readHangMotionLog. Short phases are never
 * missed (no polling), and values the world view resets afterwards stay in the log.
 */
export async function recordHangMotion(page: Page): Promise<void> {
  await page.evaluate((selector) => {
    const w = window as unknown as HangProbeWindow;
    const log: HangLogEntry[] = [];
    w.__mfwHangLog = log;
    const el = document.querySelector(selector);
    if (!el) return;
    const attrs = [
      "data-hang-motion",
      "data-hang-moves",
      "data-hang-sparkles",
      "data-hang-band",
      "data-tree-band-count",
      "data-tree-current-band",
    ];
    for (const attr of attrs) log.push({ attr, value: el.getAttribute(attr) });
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.attributeName) log.push({ attr: r.attributeName, value: el.getAttribute(r.attributeName) });
      }
    }).observe(el, { attributes: true, attributeFilter: attrs });
  }, SCENE);
}

/** The values `attr` (default data-hang-motion) took since recordHangMotion (consecutive duplicates dropped). */
export async function readHangMotionLog(page: Page, attr = "data-hang-motion"): Promise<(string | null)[]> {
  const log = await page.evaluate(() => (window as unknown as HangProbeWindow).__mfwHangLog ?? []);
  const out: (string | null)[] = [];
  for (const e of log) if (e.attr === attr && out[out.length - 1] !== e.value) out.push(e.value);
  return out;
}

export interface HangFrameEntry {
  readonly slot: string | null;
  readonly bandCount: string | null;
  readonly inView: boolean;
  /** The camera did not move since the previous recorded frame. */
  readonly cameraStill: boolean;
}

/** Technical (test only): camera moves below this between two frames count as still (= sceneProbe's rest epsilon). */
const CAMERA_STILL_EPSILON = 1e-4;

/**
 * Records, every animation frame while the flow is in RITUAL_RELEASE, the hang mesh's slot key, the tree band count, whether instance
 * 0 is in view and whether the camera is still. A server move to a new band ends RITUAL_RELEASE as soon as the ornament settles, so
 * the hanging view can only be read frame by frame (never by a later poll). Read with readHangFrames.
 */
export async function recordHangFrames(page: Page): Promise<void> {
  await page.evaluate(
    ({ name, slotKey, epsilon }) => {
      const w = window as unknown as HangProbeWindow;
      const frames: HangFrameEntry[] = [];
      w.__mfwHangFrames = frames;
      let last: { x: number; y: number; z: number } | null = null;
      const step = () => {
        const flow = document.querySelector("[data-flow-state]")?.getAttribute("data-flow-state");
        if (flow !== "RITUAL_RELEASE") return; // stop recording once the flow leaves hang mode
        const probe = w.__mfwProbe;
        const camera = probe?.camera;
        let slot: string | null = null;
        let inView = false;
        probe?.scene?.traverse((o) => {
          if (o.name !== name || (o.count ?? 0) < 1) return;
          const s = o.userData[slotKey];
          slot = typeof s === "string" ? s : null;
          if (camera && o.instanceMatrix && o.matrixWorld) {
            const m = o.instanceMatrix.array;
            const v = camera.position.clone().set(m[12], m[13], m[14]).applyMatrix4(o.matrixWorld).project(camera);
            inView = Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
          }
        });
        const p = camera?.position;
        const cameraStill =
          p !== undefined &&
          last !== null &&
          Math.abs(p.x - last.x) < epsilon &&
          Math.abs(p.y - last.y) < epsilon &&
          Math.abs(p.z - last.z) < epsilon;
        last = p ? { x: p.x, y: p.y, z: p.z } : null;
        const bandCount = document.querySelector("[data-christmas-scene]")?.getAttribute("data-tree-band-count") ?? null;
        frames.push({ slot, bandCount, inView, cameraStill });
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    { name: CHRISTMAS_E2E_HANG_MESH_NAME, slotKey: CHRISTMAS_E2E_HANG_SLOT_KEY, epsilon: CAMERA_STILL_EPSILON },
  );
}

export async function readHangFrames(page: Page): Promise<HangFrameEntry[]> {
  return page.evaluate(() => (window as unknown as HangProbeWindow).__mfwHangFrames ?? []);
}
