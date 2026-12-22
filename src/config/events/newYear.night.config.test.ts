// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hexToLinearRgb, hexToSrgb, relativeLuminance } from "@/core/math/relativeLuminance";
import { hillCrestHeight } from "@/core/world/nightSky";
import { QUALITY_TIERS } from "../performance.config";
import { NEW_YEAR_SCULPTURE_GLOW_LOOK } from "./newYear.fx.config";
import { NEW_YEAR_NIGHT_LIGHT, NEW_YEAR_PALETTE } from "./newYear.look.config";
import { NEW_YEAR_LAMP_POOL, NEW_YEAR_NIGHT_SKY, NEW_YEAR_NIGHT_SKY_GRID, NEW_YEAR_SIGN_LIGHT, NEW_YEAR_SMALL_STARS } from "./newYear.night.config";
import { NEW_YEAR_SHELL_VIEW, NEW_YEAR_SKY_BACKDROP } from "./newYear.scene.config";
import { SKY_STAR_HIT_RADIUS } from "./newYear.sky.config";

/** What the night light and three's NeutralToneMapping make of a matte, upward-facing albedo, as sRGB channels in [0, 255]. */
function drawnGround(albedo: string): number[] {
  const { hemisphere, ambient, key } = NEW_YEAR_NIGHT_LIGHT;
  const [sky, amb, sun, own] = [hemisphere.skyColor, ambient.color, key.color, albedo].map(hexToLinearRgb);
  const facing = key.position[1] / Math.hypot(...key.position);
  const lit = own.map((a, c) => (a * (hemisphere.intensity * sky[c] + ambient.intensity * amb[c] + key.intensity * sun[c] * facing)) / Math.PI);
  const low = Math.min(...lit);
  const toe = low < 0.08 ? low - 6.25 * low * low : 0.04;
  return lit.map((v) => 255 * (1.055 * Math.max(0, v - toe) ** (1 / 2.4) - 0.055));
}

describe("newYear.night.config (MFW-172)", () => {
  it("NNC1 deep-frozen", () => {
    const check = (o: unknown): void => {
      if (o === null || typeof o !== "object") return;
      expect(Object.isFrozen(o)).toBe(true);
      Object.values(o).forEach(check);
    };
    [NEW_YEAR_NIGHT_SKY, NEW_YEAR_NIGHT_SKY_GRID, NEW_YEAR_SMALL_STARS, NEW_YEAR_LAMP_POOL, NEW_YEAR_SIGN_LIGHT].forEach(check);
  });

  it("NNC2 two low hills over the whole width, the far one behind and higher where a phone looks; both in front of the small stars and the sky", () => {
    const [far, near] = NEW_YEAR_NIGHT_SKY.hills;
    expect(NEW_YEAR_NIGHT_SKY.hills).toHaveLength(2);
    const half = NEW_YEAR_SKY_BACKDROP.width / 2;
    for (let x = -half; x <= half; x += 0.25) {
      for (const hill of [far, near]) {
        expect(hillCrestHeight(hill, x)).toBeGreaterThan(0);
        expect(hillCrestHeight(hill, x)).toBeLessThan(1);
      }
      if (Math.abs(x) <= NEW_YEAR_SHELL_VIEW.frameViewSize.width / 2) {
        expect(hillCrestHeight(far, x)).toBeGreaterThan(hillCrestHeight(near, x) + 0.1);
      }
    }
    expect(near.depthOffset).toBeLessThan(far.depthOffset);
    expect(far.depthOffset).toBeLessThan(NEW_YEAR_SKY_BACKDROP.starDepthOffset);
    expect(NEW_YEAR_SKY_BACKDROP.starDepthOffset).toBeLessThan(NEW_YEAR_SKY_BACKDROP.gradientDepthOffset);
  });

  it("NNC3 the near hill's foot has the ground's drawn colour, so no edge shows between them", () => {
    expect(NEW_YEAR_NIGHT_SKY.hills[1].foot).toBe(NEW_YEAR_PALETTE.groundDrawn);
    const want = hexToSrgb(NEW_YEAR_PALETTE.groundDrawn).map((c) => c * 255);
    drawnGround(NEW_YEAR_PALETTE.plazaStone).forEach((c, i) => expect(Math.abs(c - want[i])).toBeLessThan(4));
  });

  it("NNC4 the sky darkens upward and is rows-and-stops consistent; the glow ends inside its rows", () => {
    const { stops, glow } = NEW_YEAR_NIGHT_SKY;
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i].y).toBeGreaterThan(stops[i - 1].y);
      expect(relativeLuminance(stops[i].color)).toBeLessThan(relativeLuminance(stops[i - 1].color));
    }
    const rows = [...NEW_YEAR_NIGHT_SKY_GRID.glow, ...NEW_YEAR_NIGHT_SKY_GRID.above];
    rows.forEach((y, i) => i > 0 && expect(y).toBeGreaterThanOrEqual(rows[i - 1]));
    expect(rows[0]).toBe(stops[0].y);
    expect(rows[rows.length - 1]).toBe(stops[stops.length - 1].y);
    expect(NEW_YEAR_NIGHT_SKY_GRID.above[0]).toBe(NEW_YEAR_NIGHT_SKY_GRID.glow[NEW_YEAR_NIGHT_SKY_GRID.glow.length - 1]);
    expect(glow.y + glow.radiusY).toBeLessThanOrEqual(NEW_YEAR_NIGHT_SKY_GRID.above[0]);
    expect(glow.radiusX).toBeLessThanOrEqual(NEW_YEAR_SKY_BACKDROP.width / 2);
  });

  it("NNC5 the small stars are faint and under a tenth of a wish star", () => {
    expect(NEW_YEAR_SKY_BACKDROP.starRadius).toBeLessThan(SKY_STAR_HIT_RADIUS / 10);
    for (const tier of QUALITY_TIERS) {
      const s = NEW_YEAR_SMALL_STARS[tier];
      expect(s.minScale).toBeGreaterThan(0);
      expect(s.minScale).toBeLessThan(s.maxScale);
      expect(s.maxScale).toBeLessThanOrEqual(1);
      expect(s.edgeStretch).toBeGreaterThanOrEqual(0);
      expect(s.edgeStretch).toBeLessThan(1);
    }
    expect(NEW_YEAR_SMALL_STARS.LOW.minScale).toBeGreaterThan(NEW_YEAR_SMALL_STARS.HIGH.minScale); // no antialiasing on LOW
    expect(relativeLuminance(NEW_YEAR_PALETTE.backgroundStar)).toBeLessThan(0.5);
  });

  it("NNC6 the sign: dim < lit, and a tap still adds a visible glow on top of the lit sign", () => {
    expect(NEW_YEAR_SIGN_LIGHT.dimIntensity).toBeGreaterThanOrEqual(0);
    expect(NEW_YEAR_SIGN_LIGHT.litIntensity).toBeGreaterThan(NEW_YEAR_SIGN_LIGHT.dimIntensity + 0.5);
    expect(NEW_YEAR_SIGN_LIGHT.fadeMs).toBeGreaterThan(0);
    expect(NEW_YEAR_SCULPTURE_GLOW_LOOK.peakIntensity).toBeGreaterThan(0);
  });
});
