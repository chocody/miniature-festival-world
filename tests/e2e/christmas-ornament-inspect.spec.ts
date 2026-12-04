import { expect, test, type Page } from "@playwright/test";
import {
  CHRISTMAS_E2E_DISPLAY_NAME_FALLBACK,
  CHRISTMAS_E2E_INSPECT_DIALOG_TITLE,
  CHRISTMAS_E2E_ORNAMENT_IDS_KEY,
  CHRISTMAS_E2E_PRIVATE_WISH_PATH,
  CHRISTMAS_E2E_REVEAL_LABEL,
  E2E_PRIVATE_WISH,
  christmasInspectWish,
} from "./fixtures/christmasInspectFixtures";
import { CHRISTMAS_E2E_CREATIONS_PATH } from "./fixtures/christmasFixtures";
import { CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX } from "./fixtures/christmasOrnamentFixtures";
import {
  frontOrnamentIds,
  mockPrivateWish,
  openInspectTree,
  readBubbleBox,
  readOrnamentPoint,
  seedOwnership,
  waitForInspectTree,
  type LightPreset,
} from "./helpers/christmasOrnamentInspect";
import {
  E2E_BUBBLE_ALIGN_TOLERANCE_PX,
  E2E_WISH_BUBBLE_FADE_MS,
  E2E_WISH_BUBBLE_MARGIN_MS,
  E2E_WISH_BUBBLE_TESTID,
  E2E_WISH_BUBBLE_VISIBLE_MS,
} from "./helpers/wishBubble";

/** MFW-112 (backlog 16.26): tapping an ornament shows another person's wish bubble or the own popup (christmas project). */
const SCENE = "[data-christmas-scene]";
/** HIGH tree of 12 bands on SwiftShader, plus a reload for the own ornament. */
const TEST_TIMEOUT_MS = 180_000;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Asia/Bangkok" });

const dialog = (page: Page) => page.getByRole("dialog", { name: CHRISTMAS_E2E_INSPECT_DIALOG_TITLE });
const indexOf = (id: string) => Number.parseInt(id.slice(-8), 16);

/** The design of an ornament id: the batch whose ids hold it. */
function designOf(page: Page, id: string): Promise<string | null> {
  return page.evaluate(
    ({ id, prefix, idsKey }) => {
      const probe = (window as unknown as { __mfwProbe?: { scene: { traverse(v: (o: { name: string; userData: Record<string, unknown> }) => void): void } | null } })
        .__mfwProbe;
      let design: string | null = null;
      probe?.scene?.traverse((o) => {
        const ids = o.userData[idsKey];
        if (o.name.startsWith(prefix) && Array.isArray(ids) && ids.includes(id)) design = o.name.slice(prefix.length);
      });
      return design;
    },
    { id, prefix: CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX, idsKey: CHRISTMAS_E2E_ORNAMENT_IDS_KEY },
  );
}

async function tapOrnament(page: Page, id: string): Promise<{ x: number; y: number }> {
  const at = await readOrnamentPoint(page, id);
  expect(at, `ornament ${id} on screen`).not.toBeNull();
  await page.touchscreen.tap(at!.x, at!.y);
  return at!;
}

/** Bubble over the tapped ornament: centred on its x, bottom above its y. */
async function expectBubbleOver(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => {
      const [bubble, at] = [await readBubbleBox(page), await readOrnamentPoint(page, id)];
      if (bubble === null || at === null) return false;
      return Math.abs(bubble.cx - at.x) <= E2E_BUBBLE_ALIGN_TOLERANCE_PX && bubble.bottom < at.y;
    })
    .toBe(true);
}

/** Opens the tree, picks two front ornaments: [other, own]. The own one is re-served closed and seeded as this device's, then reloaded. */
async function openWithOwn(page: Page, preset?: LightPreset): Promise<{ other: string; own: string }> {
  const tree = await openInspectTree(page, preset);
  const [other, own] = await frontOrnamentIds(page, 2);
  tree.closedIds.add(own); // the owner's reveal shows only while the public wish is closed
  await seedOwnership(page, own);
  await page.reload();
  await waitForInspectTree(page);
  return { other, own };
}

test("EI1 another person's ornament: the wish bubble over it, no dialog, gone after the fade", async ({ page }) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  await openInspectTree(page);
  const [id] = await frontOrnamentIds(page, 1);
  await tapOrnament(page, id);
  const bubble = page.getByTestId(E2E_WISH_BUBBLE_TESTID);
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText(christmasInspectWish(indexOf(id)));
  await expect(bubble).toContainText(CHRISTMAS_E2E_DISPLAY_NAME_FALLBACK);
  await expectBubbleOver(page, id);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(bubble).toHaveCount(0, { timeout: E2E_WISH_BUBBLE_VISIBLE_MS + E2E_WISH_BUBBLE_FADE_MS + E2E_WISH_BUBBLE_MARGIN_MS });
});

test("EI2 own ornament: the popup with its design, the switch and the private reveal over POST only (invariant C)", async ({ page }) => {
  test.setTimeout(TEST_TIMEOUT_MS);
  const creationBodies: string[] = [];
  page.on("response", async (response) => {
    const url = new URL(response.url());
    if (url.pathname !== CHRISTMAS_E2E_CREATIONS_PATH || response.request().method() !== "GET") return;
    creationBodies.push(await response.text().catch(() => ""));
  });
  const { own } = await openWithOwn(page);
  const mock = await mockPrivateWish(page, own);
  const design = await designOf(page, own);
  expect(design).not.toBeNull();

  await tapOrnament(page, own);
  const popup = dialog(page);
  await expect(popup).toBeVisible();
  await expect(popup.getByTestId("inspect-design")).toHaveAttribute("data-design-id", design!);
  await expect(popup.getByRole("switch")).toBeVisible();
  await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);

  await popup.getByRole("button", { name: CHRISTMAS_E2E_REVEAL_LABEL }).click();
  await expect(popup.getByText(E2E_PRIVATE_WISH)).toBeVisible();
  expect(mock.bodies).toHaveLength(1);
  expect(mock.bodies[0].creationId).toBe(own);
  const token = mock.bodies[0].ownerToken;
  expect(typeof token).toBe("string");
  expect(mock.urls.some((u) => u.includes(String(token)))).toBe(false);
  expect(mock.urls.filter((u) => new URL(u).pathname === CHRISTMAS_E2E_PRIVATE_WISH_PATH)).toHaveLength(1);
  expect(creationBodies.length).toBeGreaterThan(0);
  for (const body of creationBodies) expect(body).not.toContain(E2E_PRIVATE_WISH);
});

for (const preset of ["DAY", "NIGHT"] as const) {
  test(`EI3 screenshots ${preset}: bubble and own popup`, async ({ page }, testInfo) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const { other, own } = await openWithOwn(page, preset);
    await expect(page.locator(SCENE)).toHaveAttribute("data-light-preset", preset);

    await tapOrnament(page, other);
    await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toBeVisible();
    await expectBubbleOver(page, other);
    const shoot = async (kind: string) => {
      const file = `christmas-ornament-${kind}-${preset.toLowerCase()}.png`;
      const path = testInfo.outputPath(file);
      await page.screenshot({ path });
      await testInfo.attach(file, { path, contentType: "image/png" });
    };
    await shoot("bubble");
    // Let the bubble go first: its card takes taps, so it must not cover the own ornament.
    await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0, {
      timeout: E2E_WISH_BUBBLE_VISIBLE_MS + E2E_WISH_BUBBLE_FADE_MS + E2E_WISH_BUBBLE_MARGIN_MS,
    });

    await tapOrnament(page, own);
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId(E2E_WISH_BUBBLE_TESTID)).toHaveCount(0);
    await shoot("popup");
  });
}
