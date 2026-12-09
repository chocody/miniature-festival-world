import { expect, type Page } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH, CHRISTMAS_E2E_ZONES_PATH } from "../fixtures/christmasFixtures";
import {
  E2E_NEW_YEAR_BAND_LIMIT,
  E2E_NEW_YEAR_EVENT_ID,
  E2E_NEW_YEAR_HERO_OBJECT_NAME,
  E2E_NEW_YEAR_START_CREATE_LABEL,
  E2E_STAR_BODY_NAME,
  E2E_STAR_USERDATA_KEY,
} from "../fixtures/newYearCustomizerFixtures";
import { installSceneProbe } from "./sceneProbe";
import { forceTier } from "./stage";

interface ProbeObject {
  name: string;
  userData?: Record<string, unknown>;
  rotation?: { y: number };
  scale?: { x: number };
}
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (object: ProbeObject) => void): void } | null };
}

/** The New Year start URL: the `?event=` query beats the server's active-event override (non-production only, MFW-127). */
export const E2E_NEW_YEAR_URL = `/?event=${E2E_NEW_YEAR_EVENT_ID}&pinTier=1`;

/**
 * Opens the New Year customizer on a forced HIGH tier with the scene probe installed (call before any other goto). The world
 * endpoints are fulfilled with an empty single zone, so no console error appears without Supabase.
 */
export async function openNewYearCustomizer(page: Page): Promise<void> {
  await forceTier(page, 8, 8);
  await installSceneProbe(page);
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_ZONES_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ json: { eventId: E2E_NEW_YEAR_EVENT_ID, zoneCount: 1 } });
    },
  );
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ json: { eventId: E2E_NEW_YEAR_EVENT_ID, zoneId: 1, limit: E2E_NEW_YEAR_BAND_LIMIT, items: [] } });
    },
  );
  await page.goto(E2E_NEW_YEAR_URL);
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-active-event", E2E_NEW_YEAR_EVENT_ID);
  await page.getByRole("button", { name: E2E_NEW_YEAR_START_CREATE_LABEL, exact: true }).click();
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
}

/** Design id of every star design body (loaded) in the last rendered scene. */
export async function readHeroStarDesigns(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ name, key }) => {
      const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
      if (!scene) return [];
      const found: string[] = [];
      scene.traverse((o) => {
        if (o.name !== name) return;
        const value = o.userData?.[key];
        if (typeof value === "string") found.push(value);
      });
      return found;
    },
    { name: E2E_STAR_BODY_NAME, key: E2E_STAR_USERDATA_KEY },
  );
}

/** Yaw and scale of the hero group, or null when it is not in the scene. */
export async function readNewYearHeroPose(page: Page): Promise<{ yaw: number; scale: number } | null> {
  return page.evaluate((name) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    let pose: { yaw: number; scale: number } | null = null;
    scene.traverse((o) => {
      if (o.name === name && o.rotation && o.scale) pose = { yaw: o.rotation.y, scale: o.scale.x };
    });
    return pose;
  }, E2E_NEW_YEAR_HERO_OBJECT_NAME);
}
