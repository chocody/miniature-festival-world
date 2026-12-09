// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SNOW_FAN, CHRISTMAS_SNOWFALL, CHRISTMAS_SNOWFALL_LOOK, CHRISTMAS_SNOWFALL_NAME } from "./christmas.snow.config";
import { CHRISTMAS_SNOW_GROUND } from "./christmas.scene.config";
import { AMBIENT_MOTE_FAN } from "./loyKrathong.life.config";

describe("christmas snow config (MFW-123)", () => {
  it("SC1 the flake fan is the river mote fan; everything is frozen", () => {
    expect(CHRISTMAS_SNOW_FAN).toEqual(AMBIENT_MOTE_FAN);
    for (const o of [CHRISTMAS_SNOWFALL, CHRISTMAS_SNOW_FAN, CHRISTMAS_SNOWFALL_LOOK, CHRISTMAS_SNOWFALL_LOOK.DAY, CHRISTMAS_SNOWFALL_LOOK.NIGHT]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("SC2 values", () => {
    for (const look of Object.values(CHRISTMAS_SNOWFALL_LOOK)) {
      expect(look.color).toMatch(/^#[0-9A-F]{6}$/);
      expect(look.opacity).toBeGreaterThan(0);
      expect(look.opacity).toBeLessThanOrEqual(1);
    }
    for (const n of Object.values(CHRISTMAS_SNOWFALL)) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
    expect(CHRISTMAS_SNOWFALL.swayRadius).toBeLessThan(CHRISTMAS_SNOWFALL.volumeRadius);
    expect(CHRISTMAS_SNOWFALL.volumeRadius).toBeLessThanOrEqual(CHRISTMAS_SNOW_GROUND.radius);
    expect(CHRISTMAS_SNOWFALL_NAME).toBe("christmas-snowfall");
  });
});
