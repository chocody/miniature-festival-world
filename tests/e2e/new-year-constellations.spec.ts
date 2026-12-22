import { expect, test, type Page } from "@playwright/test";
import {
  E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT,
  E2E_NEW_YEAR_CONSTELLATION_PREFIX,
  E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
} from "./fixtures/newYearConstellationFixtures";
import { E2E_NEW_YEAR_STAR_VIEWS } from "./fixtures/newYearStarFixtures";
import { openNewYearStarSky, waitForStars } from "./helpers/newYearStars";

/**
 * MFW-150 (backlog 17-25): the constellation lines of the sky zones. MFW-178 turned them off on every tier: the scattered stars
 * read as a night sky, the lines made them a net again. Reduced motion keeps the stars at rest for the shots. Every check polls the scene probe; nothing waits on time.
 */
const PHONE = { name: "phone", width: 390, height: 844 } as const;
const DESKTOP = { name: "desktop", width: 1440, height: 900 } as const;

/** Browser-side structural type (three is not importable from the test runner). */
interface ProbeWindow {
  __mfwProbe?: { scene: { traverse(visit: (object: { name: string }) => void): void } | null };
}

const twoFrames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** The names of every constellation object (the group and the line meshes) in the rendered scene; null before the first render. */
async function readConstellations(page: Page): Promise<string[] | null> {
  return page.evaluate(
    ({ group, prefix }) => {
      const scene = (window as unknown as ProbeWindow).__mfwProbe?.scene;
      if (!scene) return null;
      const names: string[] = [];
      scene.traverse((o) => {
        if (o.name === group || o.name.startsWith(prefix)) names.push(o.name);
      });
      return names;
    },
    { group: E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME, prefix: E2E_NEW_YEAR_CONSTELLATION_PREFIX },
  );
}

test.describe("constellations", () => {
  test.use({ reducedMotion: "reduce" });

  for (const [name, tier] of [
    ["NYCE1", "HIGH"],
    ["NYCE2", "LOW"],
  ] as const) {
    test(`${name} ${tier}: no constellation object is in the scene`, async ({ page }) => {
      test.slow();
      await page.setViewportSize(PHONE);
      const v = E2E_NEW_YEAR_STAR_VIEWS[tier];
      await openNewYearStarSky(page, { tier, fullZoneIds: [6], partialZones: { 5: E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT } });
      await waitForStars(page, { zones: v.newest, lod: v.lod });
      await twoFrames(page);
      expect(await readConstellations(page)).toEqual([]);
    });
  }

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
