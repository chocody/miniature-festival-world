import { expect, type Page } from "@playwright/test";
import { mockChristmasHang } from "../fixtures/christmasHangFixtures";
import { E2E_NEW_YEAR_START_CREATE_LABEL } from "../fixtures/newYearCustomizerFixtures";
import {
  E2E_NEW_YEAR_NEXT,
  E2E_NEW_YEAR_SEND_GHOST_KEY,
  E2E_NEW_YEAR_SEND_GHOST_NAME,
  E2E_NEW_YEAR_WISH_TEXT_LABEL,
} from "../fixtures/newYearSendFixtures";
import { E2E_NEW_YEAR_STAR_SOURCE_KEY } from "../fixtures/newYearStarFixtures";
import { CLEAN_WISH } from "../fixtures/wishCopy";
import { routeNewYearSky, waitForNewYearEvent } from "./newYear";
import { E2E_PINNED_TIER_URL, installSceneProbe } from "./sceneProbe";
import { forceTier } from "./stage";

/*
 * MFW-141 send-mode e2e helpers. Never imports src/ (the literals are pinned in tests/unit/new-year-send-e2e-fixtures.test.ts). The 3D
 * state is read from DOM attributes and the scene probe, never from the camera animation.
 */

const SCENE = "[data-new-year-scene]";
/** The L17 6-zone sky directory (= NEW_YEAR_E2E_ZONE_COUNT). */
const ZONE_COUNT = 6;
/** Technical (test only): the flick travels this fraction of the canvas height upwards. */
export const FLICK_E2E_HEIGHT_FRACTION = 0.3;
/** Technical (test only): pointer moves between press and release (few, so SwiftShader keeps the gesture fast). */
export const FLICK_E2E_STEPS = 2;

const root = (page: Page) => page.locator("[data-flow-state]");
const scene = (page: Page) => page.locator(SCENE);

/**
 * A HIGH tier, the scene probe, the 6-zone sky with `fullZoneIds` full of stars, then the POST mock (event-agnostic; echoes the
 * coord in `postZoneId`); land, start, customise, wish → RITUAL_RELEASE. Call before any other goto. Returns the POST mock.
 */
export async function toNewYearSend(
  page: Page,
  options: {
    readonly fullZoneIds: readonly number[];
    readonly postZoneId: number;
    /** zone -> number of stars served (the first slots). */
    readonly partialZones?: Readonly<Record<number, number>>;
    /** MFW-142: what the mocked server stores for the sent coord (a server move); default: the echo on `postZoneId`. */
    readonly respond?: Parameters<typeof mockChristmasHang>[1]["respond"];
  },
): ReturnType<typeof mockChristmasHang> {
  await forceTier(page, 8, 8);
  await installSceneProbe(page);
  await routeNewYearSky(page, { zoneCount: ZONE_COUNT, fullZoneIds: options.fullZoneIds, partialZones: options.partialZones });
  const mock = await mockChristmasHang(page, { zoneId: options.postZoneId, respond: options.respond });
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForNewYearEvent(page);
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL, exact: true }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
  await page.getByRole("button", { name: E2E_NEW_YEAR_NEXT }).click();
  await page.getByRole("textbox", { name: E2E_NEW_YEAR_WISH_TEXT_LABEL }).fill(CLEAN_WISH);
  await page.getByRole("button", { name: E2E_NEW_YEAR_NEXT }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
  return mock;
}

/** Waits for send mode on `zone` and a ghost there; returns the ghost key (`zone|u|v`). */
export async function waitForSendGhost(page: Page, zone: number): Promise<string> {
  await expect(scene(page)).toHaveAttribute("data-send-zone", String(zone));
  await expect(scene(page)).toHaveAttribute("data-send-ghost", new RegExp(`^${zone}\\|[\\d.e+-]+\\|[\\d.e+-]+$`));
  return (await scene(page).getAttribute("data-send-ghost")) ?? "";
}

/** A ghost key → its zone and the PLANAR_ZONE coord it names. */
export function parseSendGhost(key: string): { zone: number; coord: { mode: "PLANAR_ZONE"; u: number; v: number } } {
  const [zone, u, v] = key.split("|").map(Number);
  return { zone, coord: { mode: "PLANAR_ZONE", u, v } };
}

/** An upward flick on the canvas: press at the centre, move up FLICK_E2E_HEIGHT_FRACTION of its height, release. */
export async function flickUp(page: Page): Promise<void> {
  const box = (await page.locator(`${SCENE} canvas`).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - box.height * FLICK_E2E_HEIGHT_FRACTION, { steps: FLICK_E2E_STEPS });
  await page.mouse.up();
}

/** Browser-side structural types (three is not importable from the test runner). */
interface ProbeObject {
  name: string;
  visible: boolean;
  userData: Record<string, unknown>;
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (o: ProbeObject) => void): void } | null };
}

export interface SendGhostMeshState {
  readonly key: string | null;
  readonly source: string | null;
  readonly visible: boolean;
}

/** The send ghost mesh as last rendered (null fields when absent). */
export async function readSendGhostMesh(page: Page): Promise<SendGhostMeshState> {
  return page.evaluate(
    ({ name, ghostKey, sourceKey }) => {
      const state = { key: null as string | null, source: null as string | null, visible: false };
      (window as unknown as ProbeWindow).__mfwProbe?.scene?.traverse((o) => {
        if (o.name !== name) return;
        const k = o.userData[ghostKey];
        const s = o.userData[sourceKey];
        state.key = typeof k === "string" ? k : null;
        state.source = typeof s === "string" ? s : null;
        state.visible = o.visible;
      });
      return state;
    },
    { name: E2E_NEW_YEAR_SEND_GHOST_NAME, ghostKey: E2E_NEW_YEAR_SEND_GHOST_KEY, sourceKey: E2E_NEW_YEAR_STAR_SOURCE_KEY },
  );
}

interface ProbePoint {
  clone(): ProbePoint;
  setFromMatrixPosition(m: unknown): ProbePoint;
  project(camera: unknown): ProbePoint;
  x: number;
  y: number;
}

/** Where the send ghost is on screen (client px), and whether the canvas is the topmost element there; null when it is not drawn. */
export async function readSendGhostPoint(page: Page): Promise<{ x: number; y: number; onCanvas: boolean } | null> {
  return page.evaluate((name) => {
    const probe = (window as unknown as { __mfwProbe?: { scene: unknown; camera: { position: ProbePoint } | null } }).__mfwProbe;
    const scene = probe?.scene as { traverse(visit: (o: ProbeObject & { matrixWorld: unknown }) => void): void } | null | undefined;
    const canvas = document.querySelector("canvas");
    if (!scene || !probe?.camera || !canvas) return null;
    let matrix: unknown = null;
    scene.traverse((o) => {
      if (o.name === name && o.visible) matrix = o.matrixWorld;
    });
    if (matrix === null) return null;
    const p = probe.camera.position.clone().setFromMatrixPosition(matrix).project(probe.camera);
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + ((p.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - p.y) / 2) * rect.height;
    return { x, y, onCanvas: document.elementFromPoint(x, y) === canvas };
  }, E2E_NEW_YEAR_SEND_GHOST_NAME);
}

export interface StarLogEntry {
  readonly attr: string;
  readonly value: string | null;
}
interface StarLogWindow {
  __mfwStarLog?: StarLogEntry[];
}

/** The attributes the star flight log follows (MFW-142): the four data-star-* hooks and the sky / send zone attributes. */
const STAR_LOG_ATTRS = [
  "data-star-motion",
  "data-star-moves",
  "data-star-sparkles",
  "data-star-trail",
  "data-send-zone",
  "data-sky-zone-count",
  "data-sky-current-zone",
] as const;

/**
 * Starts a MutationObserver on the scene section that logs every change of the star flight hooks and the zone attributes (no polling:
 * short phases are never missed); read it with readStarMotionLog.
 */
export async function recordStarMotion(page: Page): Promise<void> {
  await page.evaluate(
    ({ selector, attrs }) => {
      const w = window as unknown as StarLogWindow;
      const log: StarLogEntry[] = [];
      w.__mfwStarLog = log;
      const el = document.querySelector(selector);
      if (!el) return;
      for (const attr of attrs) log.push({ attr, value: el.getAttribute(attr) });
      new MutationObserver((records) => {
        for (const r of records) {
          if (r.attributeName) log.push({ attr: r.attributeName, value: el.getAttribute(r.attributeName) });
        }
      }).observe(el, { attributes: true, attributeFilter: [...attrs] });
    },
    { selector: SCENE, attrs: [...STAR_LOG_ATTRS] },
  );
}

/** The values `attr` (default data-star-motion) took since recordStarMotion (consecutive duplicates dropped). */
export async function readStarMotionLog(page: Page, attr = "data-star-motion"): Promise<(string | null)[]> {
  const log = await page.evaluate(() => (window as unknown as StarLogWindow).__mfwStarLog ?? []);
  const out: (string | null)[] = [];
  for (const e of log) if (e.attr === attr && out[out.length - 1] !== e.value) out.push(e.value);
  return out;
}
