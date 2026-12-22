import { expect, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_CREATIONS_PATH,
  CHRISTMAS_E2E_FIRST_BAND,
  CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY,
  type ChristmasBandBody,
} from "../fixtures/christmasFixtures";
import { CHRISTMAS_E2E_FIND_MY_SLOT_INDEX } from "../fixtures/christmasFindMyFixtures";
import { makeChristmasFullBandBody } from "../fixtures/christmasOrnamentFixtures";
import { CHRISTMAS_E2E_OVERVIEW_BUTTON_NAME, CHRISTMAS_E2E_OWN_POINTS_NAME } from "../fixtures/christmasOverviewFixtures";
import { routeChristmasWorld, waitForChristmasEvent } from "./christmas";
import { seedChristmasOwnBands, seededCreationId } from "./christmasNavigator";
import { E2E_PINNED_TIER_URL, installSceneProbe, waitForCameraRest } from "./sceneProbe";
import { forceTier } from "./stage";

/** MFW-173 e2e helpers: a tree with full bands and this device's ornaments in some of them, and the overview's state. */

export const OVERVIEW_SCENE = "[data-christmas-scene]";
export const E2E_TIERS = { HIGH: [8, 8], MEDIUM: [4, 6], LOW: [2, 2] } as const;

export interface OverviewTreeOptions {
  readonly bands: number;
  readonly own?: readonly number[];
  readonly size: { readonly width: number; readonly height: number };
  readonly preset?: "DAY" | "NIGHT";
  readonly tier?: keyof typeof E2E_TIERS;
  /** The body of a band; default makeChristmasFullBandBody (MFW-175). */
  readonly bandBody?: (band: number) => ChristmasBandBody;
}

/** Opens the shared world at the newest band. Returns the live list of every request to the app's API ("path?query"). */
export async function openOverviewTree(page: Page, o: OverviewTreeOptions): Promise<string[]> {
  const requests: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/")) requests.push(url.pathname + url.search);
  });
  await page.setViewportSize({ width: o.size.width, height: o.size.height });
  await installSceneProbe(page);
  const [memory, cores] = E2E_TIERS[o.tier ?? "HIGH"];
  await forceTier(page, memory, cores);
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    CHRISTMAS_E2E_LIGHT_PRESET_STORAGE_KEY,
    o.preset ?? "NIGHT",
  ] as const);
  await seedChristmasOwnBands(page, o.own ?? []);
  await routeChristmasWorld(page, { bandCount: o.bands });
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      const zone = Number(new URL(route.request().url()).searchParams.get("zone"));
      if (route.request().method() !== "GET" || !Number.isSafeInteger(zone) || zone < CHRISTMAS_E2E_FIRST_BAND) return route.fallback();
      const body = (o.bandBody ?? makeChristmasFullBandBody)(zone);
      if (!o.own?.includes(zone)) return route.fulfill({ json: body });
      const items = body.items.map((item, i) => (i === CHRISTMAS_E2E_FIND_MY_SLOT_INDEX ? { ...item, id: seededCreationId(zone) } : item));
      return route.fulfill({ json: { ...body, items } });
    },
  );
  await page.goto(E2E_PINNED_TIER_URL);
  await waitForChristmasEvent(page);
  await expect(page.locator(`${OVERVIEW_SCENE}[data-tree-band-count="${o.bands}"]`)).toBeVisible();
  await expect(page.locator(OVERVIEW_SCENE)).toHaveAttribute("data-tree-overview", "closed");
  await waitForCameraRest(page);
  return requests;
}

export const overviewButton = (page: Page) => page.getByRole("button", { name: CHRISTMAS_E2E_OVERVIEW_BUTTON_NAME });

export async function expectOverview(page: Page, state: "open" | "closed"): Promise<void> {
  await expect(page.locator(OVERVIEW_SCENE)).toHaveAttribute("data-tree-overview", state, { timeout: 30_000 });
  await waitForCameraRest(page);
}

interface ProbeObject {
  name: string;
  visible: boolean;
  geometry?: { instanceCount?: number };
}
interface ProbeWindow {
  __mfwProbe?: {
    scene: { traverse(visit: (o: ProbeObject) => void): void } | null;
    camera: { zoom: number; far: number; view: { enabled: boolean } | null } | null;
    renderer: { info: { render: { calls: number; triangles: number } } } | null;
  };
}

export interface OverviewReading {
  readonly zoom: number;
  readonly far: number;
  readonly shifted: boolean;
  /** This device's points on screen. */
  readonly ownPoints: number;
  /** The last frame, shadow pass included. */
  readonly calls: number;
  readonly triangles: number;
}

export function readOverview(page: Page): Promise<OverviewReading> {
  return page.evaluate((name) => {
    const p = (window as unknown as ProbeWindow).__mfwProbe;
    let ownPoints = 0;
    p?.scene?.traverse((o) => {
      if (o.name === name && o.visible) ownPoints = o.geometry?.instanceCount ?? 0;
    });
    return {
      zoom: p?.camera?.zoom ?? Number.NaN,
      far: p?.camera?.far ?? Number.NaN,
      shifted: p?.camera?.view?.enabled ?? false,
      ownPoints,
      calls: p?.renderer?.info.render.calls ?? Number.NaN,
      triangles: p?.renderer?.info.render.triangles ?? Number.NaN,
    };
  }, CHRISTMAS_E2E_OWN_POINTS_NAME);
}

/** Two fingers moving together or apart, around `at`, through CDP: real touch → pointer events. */
export async function pinch(page: Page, at: { x: number; y: number }, fromPx: number, toPx: number, steps = 12): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const points = (gap: number) => [
    { x: at.x - gap / 2, y: at.y, id: 1 },
    { x: at.x + gap / 2, y: at.y, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(fromPx) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(fromPx + ((toPx - fromPx) * i) / steps) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
