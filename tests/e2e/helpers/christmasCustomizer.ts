import { expect, type Page } from "@playwright/test";
import {
  E2E_HERO_OBJECT_NAME,
  E2E_ORNAMENT_BODY_NAME,
  E2E_ORNAMENT_USERDATA_KEY,
} from "../fixtures/christmasCustomizerFixtures";
import { E2E_CHRISTMAS_START_CREATE_LABEL } from "../fixtures/landingFixtures";
import { openChristmasTree } from "./christmas";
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

/** Opens the Christmas customizer on a forced HIGH tier with the scene probe installed (call before any other goto). */
export async function openChristmasCustomizer(page: Page): Promise<void> {
  await forceTier(page, 8, 8);
  await installSceneProbe(page);
  await openChristmasTree(page, 1);
  await page.getByRole("button", { name: E2E_CHRISTMAS_START_CREATE_LABEL }).click();
  await expect(page.locator("[data-flow-state]")).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
}

/** Design id of every ornament design body (GLB loaded) in the last rendered scene. */
export async function readHeroOrnamentDesigns(page: Page): Promise<string[]> {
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
    { name: E2E_ORNAMENT_BODY_NAME, key: E2E_ORNAMENT_USERDATA_KEY },
  );
}

/** Yaw and scale of the hero group, or null when it is not in the scene. */
export async function readHeroPose(page: Page): Promise<{ yaw: number; scale: number } | null> {
  return page.evaluate((name) => {
    const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
    if (!scene) return null;
    let pose: { yaw: number; scale: number } | null = null;
    scene.traverse((o) => {
      if (o.name === name && o.rotation && o.scale) pose = { yaw: o.rotation.y, scale: o.scale.x };
    });
    return pose;
  }, E2E_HERO_OBJECT_NAME);
}
