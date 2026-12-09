import { describe, expect, it } from "vitest";
import { LIGHT_PRESETS } from "../look.config";
import { CHRISTMAS_PALETTE } from "./christmas.look.config"; // test-only import (NL3); the New Year chunk never imports it
import {
  NEW_YEAR_BACKGROUND_STAR_MATERIAL,
  NEW_YEAR_CLAY_MATERIAL,
  NEW_YEAR_LIGHT_PRESET,
  NEW_YEAR_LIGHT_PRESETS,
  NEW_YEAR_NIGHT_LIGHT,
  NEW_YEAR_PALETTE,
  NEW_YEAR_PLAZA,
  NEW_YEAR_PLAZA_MATERIAL,
  NEW_YEAR_PLINTH_MATERIAL,
  NEW_YEAR_RING_PATH_MATERIAL,
  NEW_YEAR_SKY_GRADIENT_MATERIAL,
} from "./newYear.look.config";

const HEX = /^#[0-9A-F]{6}$/;
const PLAIN = [NEW_YEAR_PLAZA_MATERIAL, NEW_YEAR_RING_PATH_MATERIAL, NEW_YEAR_PLINTH_MATERIAL, NEW_YEAR_CLAY_MATERIAL, NEW_YEAR_BACKGROUND_STAR_MATERIAL];
const ALL = [...PLAIN, NEW_YEAR_SKY_GRADIENT_MATERIAL];

describe("newYear.look.config (MFW-135)", () => {
  it("NL1 NIGHT only: DAY and NIGHT are the same light with the Loy NIGHT background; everything frozen", () => {
    expect(NEW_YEAR_LIGHT_PRESET).toBe("NIGHT");
    expect(NEW_YEAR_LIGHT_PRESETS.DAY).toBe(NEW_YEAR_LIGHT_PRESETS.NIGHT);
    expect(NEW_YEAR_LIGHT_PRESETS.NIGHT).toBe(NEW_YEAR_NIGHT_LIGHT);
    expect(NEW_YEAR_NIGHT_LIGHT.background).toBe(LIGHT_PRESETS.NIGHT.background);
    expect(NEW_YEAR_NIGHT_LIGHT.hemisphere).toEqual(LIGHT_PRESETS.NIGHT.hemisphere);
    expect(NEW_YEAR_NIGHT_LIGHT.ambient).toEqual(LIGHT_PRESETS.NIGHT.ambient);
    expect(NEW_YEAR_NIGHT_LIGHT.key).toEqual(LIGHT_PRESETS.NIGHT.key);
    for (const o of [
      NEW_YEAR_LIGHT_PRESETS,
      NEW_YEAR_NIGHT_LIGHT,
      NEW_YEAR_NIGHT_LIGHT.hemisphere,
      NEW_YEAR_NIGHT_LIGHT.ambient,
      NEW_YEAR_NIGHT_LIGHT.key,
      NEW_YEAR_PALETTE,
      NEW_YEAR_PLAZA,
      NEW_YEAR_PLAZA.ringPath,
      ...ALL,
    ]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("NL2 hexes are canonical; every spec is matte; only the gradient has vertex colours", () => {
    for (const hex of Object.values(NEW_YEAR_PALETTE)) expect(hex).toMatch(HEX);
    for (const m of ALL) {
      expect(m.color).toMatch(HEX);
      if (m.emissive !== undefined) expect(m.emissive).toMatch(HEX);
      expect([m.roughness, m.metalness, m.flatShading]).toEqual([1, 0, false]);
    }
    expect(NEW_YEAR_SKY_GRADIENT_MATERIAL.vertexColors).toBe(true);
    for (const m of PLAIN) expect(m.vertexColors ?? false).toBe(false);
    expect(NEW_YEAR_BACKGROUND_STAR_MATERIAL).toMatchObject({
      color: NEW_YEAR_PALETTE.backgroundStar,
      emissive: NEW_YEAR_PALETTE.backgroundStar,
      emissiveIntensity: 1,
    });
  });

  it("NL3 the plaza is snow-free: no palette value is the Christmas snow", () => {
    for (const hex of Object.values(NEW_YEAR_PALETTE)) expect(hex).not.toBe(CHRISTMAS_PALETTE.snow);
    for (const m of ALL) expect(m.color).not.toBe(CHRISTMAS_PALETTE.snow);
  });
});
