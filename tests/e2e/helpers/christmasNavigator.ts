import type { Page } from "@playwright/test";
import { E2E_MY_CREATIONS_STORAGE_KEY } from "../fixtures/findMyFixtures";

/** MFW-110. No src/ imports: tests/unit/christmas-navigator-e2e-literals.test.ts pins the literals to the app constants. */
export const CHRISTMAS_E2E_NAV_UP = "ขึ้นไปชั้นบน"; // = CHRISTMAS_COPY.zoneNav.vertical.up
export const CHRISTMAS_E2E_NAV_DOWN = "ลงไปชั้นล่าง"; // = CHRISTMAS_COPY.zoneNav.vertical.down
export const CHRISTMAS_E2E_NAV_MIN_TARGET_PX = 44; // = MIN_TOUCH_TARGET_PX

/** Lowercase v4-shaped uuid built from the band number (matches MY_CREATION_ID_PATTERN). */
export const seededCreationId = (band: number): string => `00000000-0000-4000-8000-${String(band).padStart(12, "0")}`;

/** Before goto: seeds this device's vault with one Christmas ornament per band (only when the key is absent). */
export async function seedChristmasOwnBands(page: Page, bands: readonly number[]): Promise<void> {
  const entries = bands.map((band) => ({ band, id: seededCreationId(band) }));
  await page.addInitScript(
    ([key, list]) => {
      if (localStorage.getItem(key) !== null) return;
      const now = Date.now();
      const rows = list.map((e) => ({
        id: e.id,
        eventId: "christmas",
        zoneId: e.band,
        createdAt: new Date(now - 3_600_000).toISOString(),
        expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
      }));
      localStorage.setItem(key, JSON.stringify(rows));
    },
    [E2E_MY_CREATIONS_STORAGE_KEY, entries] as const,
  );
}
