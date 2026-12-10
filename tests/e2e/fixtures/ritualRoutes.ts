import type { Page } from "@playwright/test";

/** Duplicated literals (do not import src/ into Playwright): checked by tests/unit/ritual-e2e-fixtures.test.ts. */
export const E2E_CREATION_ID = "0f8b6c1e-3a2d-4c5b-9e7f-1a2b3c4d5e6f";
export const E2E_OWNER_TOKEN_STORAGE_KEY = "mfw:deviceOwnerToken:v1"; // = DEVICE_OWNER_TOKEN_STORAGE_KEY
const E2E_LATERAL_LIMIT = 0.5;
/**
 * Technical (test only): how long a test waits after tapping "ปล่อยกระทง" for SHARED_WORLD_EXPLORE (Playwright's default expect
 * timeout is 5 s). The release ends on the react-spring onRest of the lower + settle springs; react-spring clamps one frame's step to
 * 64 ms, so on frames slower than that the flight takes a fixed ≈ 30–37 frames instead of a fixed time, and RELEASE_SCENE_WATCHDOG_MS
 * (6 s after the save) is the app's ceiling. Measured click → SHARED_WORLD_EXPLORE at 390 × 844 on SwiftShader (MFW-1, 2026-11-27):
 * quiet LOW 2.1–2.7 s / HIGH 2.2–3.4 s; two workers on two cores LOW 2.5–3.0 s / HIGH 4.5–4.7 s; two workers on two cores with one
 * core busy LOW 2.2–3.6 s / HIGH 5.8–9.1 s (frames 150–233 ms). 15 s is ≈ 1.6× the slowest measurement and above the save + watchdog
 * ceiling (pinned > RELEASE_SCENE_WATCHDOG_MS by tests/unit/ritual-e2e-fixtures.test.ts). Only the time allowed changes, not what is
 * asserted.
 */
export const E2E_RELEASE_TO_WORLD_TIMEOUT_MS = 15_000;
const E2E_EXPIRY_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const HTTP_CREATED = 201;

export interface CapturedCreate {
  readonly url: string;
  readonly body: Record<string, unknown>;
}
export interface MockCreateOptions {
  readonly status?: number; // default 201
  readonly errorBody?: unknown; // body for a non-201 status
  readonly abort?: boolean; // simulate a network failure
  readonly moveLateralBy?: number; // 201 with the coord's lateralOffset moved (server collision), clamped to ±0.5
  readonly zoneId?: number; // zone of the created krathong, default 1
  readonly headers?: Record<string, string>; // headers on a non-201 response (MFW-121: Retry-After)
}

/** Intercepts POST /api/creations only (GET falls through to the real server or an earlier route). */
export async function mockCreateCreation(
  page: Page,
  options: MockCreateOptions = {},
): Promise<{ readonly requests: CapturedCreate[] }> {
  const requests: CapturedCreate[] = [];
  await page.route(
    (url) => url.pathname === "/api/creations",
    async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const body = JSON.parse(request.postData() ?? "{}") as Record<string, unknown>;
      requests.push({ url: request.url(), body });
      if (options.abort) return route.abort("failed");
      const status = options.status ?? HTTP_CREATED;
      if (status !== HTTP_CREATED) return route.fulfill({ status, json: options.errorBody ?? {}, headers: options.headers });
      const sent = body.coord as Record<string, unknown>;
      const lateral = Math.min(
        E2E_LATERAL_LIMIT,
        Math.max(-E2E_LATERAL_LIMIT, Number(sent.lateralOffset) + (options.moveLateralBy ?? 0)),
      );
      const now = Date.now();
      return route.fulfill({
        status: HTTP_CREATED,
        headers: { "cache-control": "no-store" },
        json: {
          creation: {
            id: E2E_CREATION_ID,
            eventId: body.eventId,
            zoneId: options.zoneId ?? 1,
            appearance: body.appearance,
            coord: { ...sent, lateralOffset: lateral },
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
