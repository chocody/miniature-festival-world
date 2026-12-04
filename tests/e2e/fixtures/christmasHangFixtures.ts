import type { Page } from "@playwright/test";
import { CHRISTMAS_E2E_CREATIONS_PATH, CHRISTMAS_E2E_FIRST_BAND } from "./christmasFixtures";
import { CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND } from "./christmasOrnamentFixtures";
import { E2E_CREATION_ID } from "./ritualRoutes";

/*
 * MFW-107 hang-mode e2e literals. No src/ imports (like christmasFixtures.ts); tests/unit/christmas-hang-e2e-fixtures.test.ts pins
 * each literal to its app constant.
 */

/** = CHRISTMAS_TREE.crownTiers.length (band 1). */
export const CHRISTMAS_E2E_CROWN_TIER_COUNT = 5;
/** = COORD_KEYS.CYLINDRICAL_SURFACE, sorted. */
export const CHRISTMAS_E2E_HANG_KEYS = ["angleDeg", "heightRatio", "mode", "tierId"] as const;
/** = CHRISTMAS_HANG_MESH_NAME */
export const CHRISTMAS_E2E_HANG_MESH_NAME = "christmas-hang-ornament";
/** = HANG_SLOT_USERDATA_KEY */
export const CHRISTMAS_E2E_HANG_SLOT_KEY = "hangSlot";

/** = tiersOfBand(CHRISTMAS_TREE, band): ascending tierIds. */
export function christmasE2eTiersOfBand(band: number): number[] {
  if (!Number.isSafeInteger(band) || band < CHRISTMAS_E2E_FIRST_BAND) throw new RangeError(`band must be >= 1, got ${band}`);
  if (band === CHRISTMAS_E2E_FIRST_BAND) return Array.from({ length: CHRISTMAS_E2E_CROWN_TIER_COUNT }, (_, i) => i);
  const first = CHRISTMAS_E2E_CROWN_TIER_COUNT + (band - CHRISTMAS_E2E_FIRST_BAND - 1) * CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND;
  return Array.from({ length: CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND }, (_, i) => first + i);
}

export interface CapturedHang {
  readonly body: Record<string, unknown>;
}

const HTTP_CREATED = 201;
const E2E_EXPIRY_DAYS = 30;
const MS_PER_DAY = 86_400_000;

/**
 * Intercepts POST /api/creations only (GET falls through to routeChristmasWorld): a 201 shaped like mockCreateCreation's, but the
 * coord is echoed unchanged (that mock adds lateralOffset, a river key) and the creation is on `zoneId`.
 */
export async function mockChristmasHang(page: Page, options: { readonly zoneId: number }): Promise<{ readonly requests: CapturedHang[] }> {
  const requests: CapturedHang[] = [];
  await page.route(
    (url) => url.pathname === CHRISTMAS_E2E_CREATIONS_PATH,
    async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const body = JSON.parse(request.postData() ?? "{}") as Record<string, unknown>;
      requests.push({ body });
      const now = Date.now();
      return route.fulfill({
        status: HTTP_CREATED,
        headers: { "cache-control": "no-store" },
        json: {
          creation: {
            id: E2E_CREATION_ID,
            eventId: body.eventId,
            zoneId: options.zoneId,
            appearance: body.appearance,
            coord: body.coord,
            publicWishText: body.wishVisibility === "public" ? body.wishText : null,
            createdAt: new Date(now).toISOString(),
            expiresAt: new Date(now + E2E_EXPIRY_DAYS * MS_PER_DAY).toISOString(),
          },
        },
      });
    },
  );
  return { requests };
}
