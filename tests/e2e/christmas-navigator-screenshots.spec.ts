import { expect, test } from "@playwright/test";
import { openChristmasTree } from "./helpers/christmas";
import { CHRISTMAS_E2E_NAV_UP, seedChristmasOwnBands } from "./helpers/christmasNavigator";
import { installSceneProbe } from "./helpers/sceneProbe";

/** MFW-110 CN7: screenshots of the vertical navigator and gauge at the newest and the top band, phone and desktop. */
const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
const BANDS = 12; // = CHRISTMAS_E2E_BAND_COUNT

test.use({ reducedMotion: "reduce" });

for (const size of SIZES) {
  test(`CN7 ${size.name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await installSceneProbe(page);
    await seedChristmasOwnBands(page, [3, 9]);
    await openChristmasTree(page, BANDS);
    const shoot = async (label: string) => {
      const name = `nav-${size.name}-${label}`;
      const path = testInfo.outputPath(`${name}.png`);
      await page.screenshot({ path });
      await testInfo.attach(name, { path, contentType: "image/png" });
    };
    await shoot("newest");
    const up = page.getByRole("button", { name: CHRISTMAS_E2E_NAV_UP });
    for (let band = BANDS - 1; band >= 1; band--) {
      await up.click();
      await expect(page.locator("[data-christmas-scene]")).toHaveAttribute("data-tree-current-band", String(band));
    }
    await shoot("top");
  });
}
