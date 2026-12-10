import { expect, test } from "@playwright/test";
import { E2E_CHRISTMAS_HANG_BUTTON } from "./fixtures/rateLimitFixtures";
import { toChristmasRitual } from "./helpers/christmasHang";
import { expectWorldAfterRelease } from "./helpers/release";

/*
 * MFW-156: on a non-production build (this Loy project's server: the code constant is Loy Krathong) a preview opened with
 * ?event=christmas can hang. Nothing is mocked: the real POST /api/creations answers (in-memory backend off production).
 */
test("PCH1 ?event=christmas hangs an ornament against the real create route", async ({ page }) => {
  await toChristmasRitual(page, "/?event=christmas");
  const created = page.waitForResponse((r) => r.url().endsWith("/api/creations") && r.request().method() === "POST");
  await page.getByRole("button", { name: E2E_CHRISTMAS_HANG_BUTTON, exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { creation?: { eventId?: string } };
  expect(body.creation?.eventId).toBe("christmas");
  await expectWorldAfterRelease(page);
});
