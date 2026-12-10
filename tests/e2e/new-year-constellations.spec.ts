import { expect, test, type Page } from "@playwright/test";
import {
  E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS,
  E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT,
  E2E_NEW_YEAR_CONSTELLATION_PREFIX,
  E2E_NEW_YEAR_CONSTELLATION_SEGMENTS_KEY,
  E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
} from "./fixtures/newYearConstellationFixtures";
import { E2E_NEW_YEAR_STAR_VIEWS } from "./fixtures/newYearStarFixtures";
import { openNewYearStarSky, waitForStars } from "./helpers/newYearStars";

/**
 * MFW-150 (backlog 17-25): the constellation lines of the sky zones. Reduced motion keeps the stars at rest for the shots. Every
 * check polls the scene probe; nothing waits on time.
 */
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;

/** Browser-side structural type (three is not importable from the test runner). */
interface ProbeObject {
  name: string;
  visible: boolean;
  userData: Record<string, unknown>;
}
interface ProbeScene {
  traverse(visit: (object: ProbeObject) => void): void;
}
interface ProbeWindow {
  __mfwProbe?: { scene: ProbeScene | null };
}
interface LineState {
  readonly segments: number;
  readonly visible: boolean;
}

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** The constellation line meshes by zone id, and whether the group exists. */
async function readConstellations(page: Page): Promise<{ group: boolean; lines: Record<string, LineState> }> {
  return page.evaluate(
    ({ group, prefix, key }) => {
      const out = { group: false, lines: {} as Record<string, LineState> };
      const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
      if (!scene) return out;
      scene.traverse((o) => {
        if (o.name === group) out.group = true;
        else if (o.name.startsWith(prefix)) {
          out.lines[o.name.slice(prefix.length)] = { segments: Number(o.userData[key] ?? 0), visible: o.visible };
        }
      });
      return out;
    },
    {
      group: E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
      prefix: E2E_NEW_YEAR_CONSTELLATION_PREFIX,
      key: E2E_NEW_YEAR_CONSTELLATION_SEGMENTS_KEY,
    },
  );
}

const HALF_SEGMENTS = E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT - 1;

test.describe("constellations", () => {
  test.use({ reducedMotion: "reduce" });

  test("NYCE1 HIGH: one line mesh per zone of the star window, linking each star to an earlier one", async ({ page }) => {
    test.slow();
    await page.setViewportSize(PHONE);
    await openNewYearStarSky(page, {
      tier: "HIGH",
      fullZoneIds: [6],
      partialZones: { 5: E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT },
    });
    await expect
      .poll(async () => {
        const { lines } = await readConstellations(page);
        return ["6", "5", "4"].map((z) => lines[z] ?? null);
      })
      .toEqual([
        { segments: E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS, visible: true },
        { segments: HALF_SEGMENTS, visible: true },
        { segments: 0, visible: false },
      ]);
  });

  test("NYCE2 LOW: no constellation object is in the scene", async ({ page }) => {
    test.slow();
    await page.setViewportSize(PHONE);
    const v = E2E_NEW_YEAR_STAR_VIEWS.LOW;
    await openNewYearStarSky(page, { tier: "LOW", fullZoneIds: [6] });
    await waitForStars(page, { zones: v.newest, lod: v.lod });
    await twoFrames(page);
    const state = await readConstellations(page);
    expect(state.group).toBe(false);
    expect(Object.keys(state.lines)).toEqual([]);
  });

  for (const fill of ["half", "full"] as const) {
    for (const size of [PHONE, DESKTOP]) {
      test(`NYCE3 screenshot of a ${fill} zone, HIGH ${size.name}`, async ({ page }, testInfo) => {
        test.slow();
        await page.setViewportSize({ width: size.width, height: size.height });
        const v = E2E_NEW_YEAR_STAR_VIEWS.HIGH;
        await openNewYearStarSky(
          page,
          fill === "half"
            ? { tier: "HIGH", fullZoneIds: [], partialZones: { 6: E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT } }
            : { tier: "HIGH", fullZoneIds: [6] },
        );
        await waitForStars(page, { zones: v.newest, lod: v.lod });
        await expect
          .poll(async () => (await readConstellations(page)).lines["6"]?.segments)
          .toBe(fill === "half" ? HALF_SEGMENTS : E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS);
        await page.addStyleTag({ content: '[data-testid="overlay-layer"] { visibility: hidden !important; }' });
        await twoFrames(page);
        const file = `new-year-constellations-${fill}-${size.name}.png`;
        const path = testInfo.outputPath(file);
        await page.screenshot({ path });
        await testInfo.attach(file, { path, contentType: "image/png" });
      });
    }
  }
});
