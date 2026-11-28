import { expect, test, type Page } from "@playwright/test";
import { mockCreateCreation } from "./fixtures/ritualRoutes";
import {
  E2E_CHRISTMAS_HANG_BUTTON,
  E2E_CHRISTMAS_NEXT,
  E2E_CHRISTMAS_RATE_LIMITED_RELEASE,
  E2E_CHRISTMAS_WISH_TEXT_LABEL,
  E2E_COOLDOWN_MARGIN_MS,
  E2E_RETRY_AFTER_SECONDS,
} from "./fixtures/rateLimitFixtures";
import { CLEAN_WISH } from "./fixtures/wishCopy";
import { routeChristmasWorld, waitForChristmasEvent } from "./helpers/christmas";
import { E2E_CHRISTMAS_START_CREATE_LABEL } from "./fixtures/landingFixtures";

/** MFW-121 (Christmas): a 429 on the hang shows the calm line and the hang button waits out Retry-After. */
const root = (page: Page) => page.locator("[data-flow-state]");
const hangButton = (page: Page) => page.getByRole("button", { name: E2E_CHRISTMAS_HANG_BUTTON });

/** The one place that knows how the flow starts: land in the world, press the start button (MFW-154). */
async function toRitual(page: Page) {
  await page.goto("/");
  await waitForChristmasEvent(page);
  await expect(root(page)).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
  await page.getByRole("button", { name: E2E_CHRISTMAS_START_CREATE_LABEL, exact: true }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "CUSTOMIZE_OBJECT");
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await page.getByRole("textbox", { name: E2E_CHRISTMAS_WISH_TEXT_LABEL }).fill(CLEAN_WISH);
  await page.getByRole("button", { name: E2E_CHRISTMAS_NEXT }).click();
  await expect(root(page)).toHaveAttribute("data-flow-state", "RITUAL_RELEASE");
}

test("RL-E3: 429 on hang: Christmas calm message, the hang button waits out Retry-After", async ({ page }) => {
  await routeChristmasWorld(page);
  const mock = await mockCreateCreation(page, {
    status: 429,
    errorBody: { error: "rate_limited" },
    headers: { "Retry-After": String(E2E_RETRY_AFTER_SECONDS) },
  });
  await toRitual(page);
  await hangButton(page).click();
  await expect(page.getByTestId("ritual-status")).toHaveText(E2E_CHRISTMAS_RATE_LIMITED_RELEASE);
  await expect(root(page)).toHaveAttribute("data-ritual-error", "rate_limited");
  await expect(hangButton(page)).toBeDisabled();
  await expect(hangButton(page)).toBeEnabled({ timeout: E2E_RETRY_AFTER_SECONDS * 1000 + E2E_COOLDOWN_MARGIN_MS });
  expect(mock.requests).toHaveLength(1);
  expect(mock.requests[0].body).toMatchObject({ eventId: "christmas", coord: { mode: "CYLINDRICAL_SURFACE" } });
});
