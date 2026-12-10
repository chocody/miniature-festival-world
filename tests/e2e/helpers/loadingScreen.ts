import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { FestivalEventId } from "../../../src/config/events";
import { getEventCopy } from "../../../src/config/events/eventCopy.config";
import { LOADING_SCREEN_TIMINGS } from "../../../src/config/loadingScreen.config";

const LOADING_SCREEN_GONE_TIMEOUT_MS = LOADING_SCREEN_TIMINGS.maxMs + LOADING_SCREEN_TIMINGS.fadeMs + 5_000;

/** MFW-162: the loading screen covers the stage until the scene is ready; raw pointer input must wait until it is gone. */
export async function waitForLoadingScreenGone(page: Page): Promise<void> {
  await expect(page.getByTestId("loading-screen")).toHaveCount(0, { timeout: LOADING_SCREEN_GONE_TIMEOUT_MS });
}

/**
 * MFW-162: the loading screen is in the server HTML (so it is the first paint) with the event's status line and first
 * greeting, and it hides by itself once the scene is ready (at the latest at the hard cap).
 */
export async function expectLoadingScreenLifecycle(page: Page, request: APIRequestContext, eventId: FestivalEventId): Promise<void> {
  const copy = getEventCopy(eventId).loading;
  const html = await (await request.get("/")).text();
  expect(html).toContain('data-testid="loading-screen"');
  expect(html).toContain(copy.status);
  expect(html).toContain(copy.greetings[0]);

  await page.goto("/");
  const root = page.locator("[data-flow-state]");
  await expect(root).toHaveAttribute("data-active-event", eventId);
  await waitForLoadingScreenGone(page);
  await expect(page.locator("canvas")).toBeVisible();
}
