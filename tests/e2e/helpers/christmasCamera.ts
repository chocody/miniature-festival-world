import type { Page } from "@playwright/test";

/*
 * MFW-103 tree camera e2e helpers. Never imports src/ (tests/unit/christmas-camera-e2e-literals.test.ts pins the app literal
 * below to its constant).
 */

/** One tap on the HUD rotate button turns the tree view by this (= WORLD_VIEW_ROTATE_STEP_RADIANS). */
export const CHRISTMAS_E2E_ROTATE_STEP_RAD = Math.PI / 4;
/** Test only: one drag stroke, CSS px (less than one band of vertical travel at the framed zoom). */
export const CHRISTMAS_E2E_DRAG_STROKE_PX = 100;
/**
 * Test only: CT1 holds the pointer still this long before lifting it, longer than the release idle time (CAMERA_PAN_RELEASE_IDLE_MS),
 * so the stroke ends without a coast (an instant mouse stroke would release at the speed cap and could orbit past ±π).
 */
export const CHRISTMAS_E2E_STROKE_SETTLE_MS = 300;
/** Test only: most downward strokes CT2 makes while waiting for the current band to change. */
export const CHRISTMAS_E2E_MAX_STROKES = 12;

interface ProbeWindow {
  __mfwProbe?: { camera: { position: { x: number; z: number } } | null };
}

/** The tree camera's yaw: atan2(x, z) of the camera position (the camera orbits the trunk axis x = z = 0). Null before a render. */
export async function readTreeYaw(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const camera = (window as unknown as ProbeWindow).__mfwProbe?.camera;
    return camera ? Math.atan2(camera.position.x, camera.position.z) : null;
  });
}
