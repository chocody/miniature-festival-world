import { expect, test, type Locator, type Page } from "@playwright/test";
import { PREVIEW_EVENT_CHOOSER_COPY } from "../../src/config/previewEventChooser.config";
import { CHRISTMAS_E2E_EVENT_ID } from "./fixtures/christmasFixtures";
import { mockCreateCreation } from "./fixtures/ritualRoutes";
import { E2E_EVENT_ID, makeZoneBody } from "./fixtures/zoneFixtures";
import { openCustomizer } from "./helpers/activeEvent";
import { lowTier } from "./helpers/ownKrathongPopup";
import { expectWorldAfterRelease } from "./helpers/release";
import { E2E_PINNED_TIER_URL } from "./helpers/sceneProbe";
import { completeWishStep } from "./helpers/wishStep";

const ACTIVE = "[data-flow-state]";
const chooserOf = (page: Page) => page.getByTestId("preview-event-chooser");
const summaryOf = (page: Page) => chooserOf(page).locator("summary");

async function expectActive(page: Page, eventId: string) {
  await expect(page.locator(ACTIVE)).toHaveAttribute("data-active-event", eventId);
}

test("PEC-E1 ?event=christmas opens Christmas", async ({ page }) => {
  const response = await page.goto(`/?event=${CHRISTMAS_E2E_EVENT_ID}`);
  expect(response?.status()).toBe(200);
  await expectActive(page, CHRISTMAS_E2E_EVENT_ID);
  await expect(chooserOf(page)).toBeVisible();
});

test("PEC-E2 no query opens the env override and marks it current", async ({ page }) => {
  await page.goto("/");
  await expectActive(page, E2E_EVENT_ID);
  await expect(summaryOf(page)).toHaveAttribute("aria-label", PREVIEW_EVENT_CHOOSER_COPY.summaryLabel);
  const buttons = chooserOf(page).locator("button");
  await expect(buttons).toHaveCount(3);
  await expect(chooserOf(page).locator(`button[data-event-id="${E2E_EVENT_ID}"]`)).toHaveAttribute("aria-current", "true");
});

test("PEC-E7 ?event=new_year opens New Year on a non-production build", async ({ page }) => {
  const response = await page.goto("/?event=new_year");
  expect(response?.status()).toBe(200);
  await expectActive(page, "new_year");
  await expect(chooserOf(page).locator('button[data-event-id="new_year"]')).toHaveAttribute("aria-current", "true");
});

test("PEC-E3 keyboard access and 44 px targets", async ({ page }) => {
  await page.goto("/");
  await expectActive(page, E2E_EVENT_ID);
  await summaryOf(page).focus();
  await page.keyboard.press("Enter");
  await expect(chooserOf(page)).toHaveAttribute("open", "");
  const targets: Locator[] = [summaryOf(page)];
  const buttons = chooserOf(page).locator("button");
  for (let i = 0; i < (await buttons.count()); i++) targets.push(buttons.nth(i));
  for (const t of targets) {
    const box = await t.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const christmas = chooserOf(page).locator(`button[data-event-id="${CHRISTMAS_E2E_EVENT_ID}"]`);
  for (let i = 0; i < 40; i++) {
    if (await christmas.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(christmas).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => u.search === `?event=${CHRISTMAS_E2E_EVENT_ID}`);
  await expectActive(page, CHRISTMAS_E2E_EVENT_ID);
});

test("PEC-E4 unknown and disabled ids fail closed", async ({ page }) => {
  for (const id of ["nope", "halloween"]) {
    await page.goto(`/?event=${id}`);
    await expect(page.getByTestId("no-active-event")).toBeVisible();
    await expect(page.locator(ACTIVE)).toHaveCount(0);
    await expect(chooserOf(page)).toBeVisible();
    await expect(chooserOf(page).locator("[aria-current]")).toHaveCount(0);
  }
});

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [1440, 900],
] as const) {
  test(`PEC-E5 no overlap with the HUD at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expectActive(page, E2E_EVENT_ID);
    const layer = page.getByTestId("overlay-layer");
    await expect(layer.locator("> *").first()).toBeVisible();
    const chooser = await chooserOf(page).boundingBox();
    expect(chooser).not.toBeNull();
    const c = chooser!;
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.y).toBeGreaterThanOrEqual(0);
    expect(c.x + c.width).toBeLessThanOrEqual(width);
    expect(c.y + c.height).toBeLessThanOrEqual(height);
    const selector =
      '[data-overlay-slot], [data-testid="overlay-layer"] :is(button, a[href], input, select, textarea, [role="switch"], [role="slider"])';
    // The chooser lives in the corner column, so that container and the chooser's own parts are not "others".
    const others = page.locator(selector).filter({
      hasNot: page.locator('[data-testid="preview-event-chooser"]'),
    });
    for (let i = 0; i < (await others.count()); i++) {
      const el = others.nth(i);
      if (!(await el.isVisible())) continue;
      if (await el.evaluate((n) => n.closest('[data-testid="preview-event-chooser"]') !== null || n.matches('[data-overlay-slot="corner"]'))) continue;
      const b = await el.boundingBox();
      if (b === null) continue;
      const overlap = Math.min(c.x + c.width, b.x + b.width) > Math.max(c.x, b.x) &&
        Math.min(c.y + c.height, b.y + b.height) > Math.max(c.y, b.y);
      expect(overlap, `${selector}: chooser ${JSON.stringify(c)} vs ${JSON.stringify(b)}`).toBe(false);
    }
  });

  test(`PEC-E5b the chooser never intercepts panel or wish controls at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expectActive(page, E2E_EVENT_ID);
    await openCustomizer(page); // MFW-154: the customizer opens from the landing's start button
    const probe = async (selector: string) => {
      const els = page.locator(selector);
      const n = await els.count();
      expect(n, selector).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const el = els.nth(i);
        if (!(await el.isVisible())) continue;
        const hit = await el.evaluate((node) => {
          const r = node.getBoundingClientRect();
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return top !== null && top.closest('[data-testid="preview-event-chooser"]') !== null;
        });
        expect(hit, `chooser intercepts ${selector} #${i}`).toBe(false);
      }
    };
    await expect(page.getByTestId("customizer-panel")).toBeVisible();
    await probe('[data-testid="customizer-panel"] :is(button, [role="tab"], [role="radio"], input)');
    await page.getByRole("button", { name: "ถัดไป" }).click();
    await expect(page.locator(ACTIVE)).toHaveAttribute("data-flow-state", "WRITE_WISH");
    await probe('[data-testid="wish-modal"] :is(textarea, input, button, [role="switch"])');
  });
}

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [1440, 900],
] as const) {
  test(`PEC-E6 world state: chooser clear of the navigator and HUD buttons at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await lowTier(page);
    await page.route(
      (url) => url.pathname === "/api/zones",
      (route) => route.fulfill({ json: { eventId: E2E_EVENT_ID, zoneCount: 3 } }),
    );
    await page.route(
      (url) => url.pathname === "/api/creations",
      (route) => route.fulfill({ json: makeZoneBody(Number(new URL(route.request().url()).searchParams.get("zone") ?? "1"), 2) }),
    );
    await mockCreateCreation(page, { zoneId: 1 }); // after the GET route: it only intercepts POST and falls through otherwise
    await page.goto(E2E_PINNED_TIER_URL);
    await expectActive(page, E2E_EVENT_ID);
    await openCustomizer(page); // MFW-154: the customizer opens from the landing's start button
    await page.getByRole("button", { name: "ถัดไป" }).click();
    await completeWishStep(page);
    await page.getByRole("button", { name: "ปล่อยกระทง" }).click();
    await expectWorldAfterRelease(page);
    await expect(page.getByTestId("zone-navigator")).toHaveAttribute("data-zone-count", "3");
    const c = (await summaryOf(page).boundingBox())!;
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.y + c.height).toBeLessThanOrEqual(height);
    const targets = page.locator(
      '[data-testid="zone-navigator"], [data-overlay-slot="top"], [data-overlay-slot="corner"] :is(button, [role="switch"])',
    );
    for (let i = 0; i < (await targets.count()); i++) {
      const el = targets.nth(i);
      if (!(await el.isVisible())) continue;
      if (await el.evaluate((n) => n.closest('[data-testid="preview-event-chooser"]') !== null)) continue;
      const b = (await el.boundingBox())!;
      const overlap = Math.min(c.x + c.width, b.x + b.width) > Math.max(c.x, b.x) &&
        Math.min(c.y + c.height, b.y + b.height) > Math.max(c.y, b.y);
      expect(overlap, `chooser ${JSON.stringify(c)} vs target #${i} ${JSON.stringify(b)}`).toBe(false);
      const hit = await el.evaluate((n) => {
        const r = n.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return top !== null && top.closest('[data-testid="preview-event-chooser"]') !== null;
      });
      expect(hit, `chooser intercepts target #${i}`).toBe(false);
    }
  });
}
