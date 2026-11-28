import { expect, test, type Page } from "@playwright/test";
import { mockCreateCreation } from "./fixtures/ritualRoutes";
import {
  E2E_COOLDOWN_MARGIN_MS,
  E2E_LOY_RATE_LIMITED_RELEASE,
  E2E_RATE_LIMITED_REPORT,
  E2E_REPORT_RETRY,
  E2E_RETRY_AFTER_SECONDS,
} from "./fixtures/rateLimitFixtures";
import { completeWishStep } from "./helpers/wishStep";
import { openCustomizer } from "./helpers/activeEvent";
import { E2E_SWIFTSHADER_3D_VIEWPORT } from "./fixtures/stageFixtures";
import { expectWorldAfterRelease } from "./helpers/release";
import { locateKrathongById } from "./helpers/sceneProbe";
import {
  E2E_BUBBLE_ITEM_ID,
  E2E_REPORT_CONFIRM,
  E2E_REPORT_LABEL,
  E2E_REPORT_RECEIVED,
  E2E_WISH_BUBBLE_TESTID,
  routeOtherKrathongs,
  walkToWorldLow,
} from "./helpers/wishBubble";

/** MFW-121: a 429 reads as "wait a moment" and the send control waits out Retry-After (mocked; the server limit is 16.9). */
test.use({ hasTouch: true, viewport: E2E_SWIFTSHADER_3D_VIEWPORT });

const COOLDOWN_TIMEOUT_MS = E2E_RETRY_AFTER_SECONDS * 1000 + E2E_COOLDOWN_MARGIN_MS;
const root = (page: Page) => page.locator("[data-flow-state]");
const releaseButton = (page: Page) => page.getByRole("button", { name: "ปล่อยกระทง" });
const bubble = (page: Page) => page.getByTestId(E2E_WISH_BUBBLE_TESTID);

/** The one place that knows how the flow starts: land in the world, press the start button (MFW-154). */
async function toRitual(page: Page) {
  await page.goto("/");
  await openCustomizer(page);
  await page.getByRole("button", { name: "ถัดไป" }).click();
  await completeWishStep(page);
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
}

test("RL-E1: 429 on release: calm message, the button waits out Retry-After, then the retry saves", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const limited = await mockCreateCreation(page, {
    status: 429,
    errorBody: { error: "rate_limited" },
    headers: { "Retry-After": String(E2E_RETRY_AFTER_SECONDS) },
  });
  await toRitual(page);
  await releaseButton(page).click();
  await expect(page.getByTestId("ritual-status")).toHaveText(E2E_LOY_RATE_LIMITED_RELEASE);
  await expect(root(page)).toHaveAttribute("data-ritual-error", "rate_limited");
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
  await expect(releaseButton(page)).toBeDisabled();
  await expect(releaseButton(page)).toBeEnabled({ timeout: COOLDOWN_TIMEOUT_MS });
  await page.unroute((url) => url.pathname === "/api/creations");
  await mockCreateCreation(page);
  await releaseButton(page).click();
  await expectWorldAfterRelease(page);
  expect(limited.requests).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("RL-E2: 429 on report: the bubble says so, the retry waits, then the report is received", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route(
    (url) => url.pathname === "/api/reports",
    async (route) => {
      bodies.push(route.request().postDataJSON());
      if (bodies.length === 1) {
        await route.fulfill({
          status: 429,
          json: { error: "rate_limited" },
          headers: { "Retry-After": String(E2E_RETRY_AFTER_SECONDS) },
        });
        return;
      }
      await route.fulfill({ status: 202, json: { ok: true } });
    },
  );
  await routeOtherKrathongs(page);
  await walkToWorldLow(page);
  const point = await locateKrathongById(page, E2E_BUBBLE_ITEM_ID);
  await page.touchscreen.tap(point.x, point.y);
  await expect(bubble(page)).toBeVisible();
  // Same pattern as wish-bubble W2: focus pauses the bubble's lifetime, the click is dispatched on the button itself.
  const report = bubble(page).getByRole("button", { name: E2E_REPORT_LABEL });
  await expect(report).toBeVisible();
  await report.focus();
  await expect(bubble(page)).toHaveAttribute("data-wish-bubble-phase", "shown");
  await report.dispatchEvent("click");
  const confirm = bubble(page).getByRole("button", { name: E2E_REPORT_CONFIRM });
  await expect(confirm).toBeVisible();
  await confirm.dispatchEvent("click");
  await expect(bubble(page)).toContainText(E2E_RATE_LIMITED_REPORT);
  const retry = bubble(page).getByRole("button", { name: E2E_REPORT_RETRY });
  await expect(retry).toBeDisabled();
  await expect(retry).toBeEnabled({ timeout: COOLDOWN_TIMEOUT_MS });
  await retry.dispatchEvent("click");
  await expect(bubble(page)).toContainText(E2E_REPORT_RECEIVED);
  expect(bodies).toEqual([{ creationId: E2E_BUBBLE_ITEM_ID }, { creationId: E2E_BUBBLE_ITEM_ID }]);
});
