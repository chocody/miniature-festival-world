// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  LIGHT_PRESET_IDS,
  LIGHT_PRESETS,
  LOOK_MIN_ALBEDO_LUMINANCE,
  LOOK_MIN_LIT_LUMINANCE,
} from "@/config/look.config";
import { relativeLuminance } from "@/core/math/relativeLuminance";
import { estimateLitLuminance, type Vec3Tuple } from "@/core/world/litLuminance";
import {
  CHRISTMAS_LIGHT_PRESETS,
  CHRISTMAS_PALETTE,
  CHRISTMAS_PLAZA,
  CHRISTMAS_RING_PATH_MATERIAL,
  CHRISTMAS_SNOW_MATERIAL,
  CHRISTMAS_SNOW_MAX_LIT_LUMINANCE,
} from "./christmas.look.config";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_SNOW_GROUND, CHRISTMAS_TREE_LOOK } from "./christmas.scene.config";
import { TREE_RADIUS_MAX } from "./christmas.tree.config";

const HEX = /^#[0-9A-F]{6}$/;
const UP: Vec3Tuple = [0, 1, 0];
const SIDE: Vec3Tuple = [0, 0, 1]; // the Christmas camera is on +Z at yaw 0

describe("christmas look config (MFW-102)", () => {
  it("LK1 canonical hexes and every object frozen", () => {
    for (const [k, v] of Object.entries(CHRISTMAS_PALETTE)) expect(v, k).toMatch(HEX);
    for (const id of LIGHT_PRESET_IDS) {
      const p = CHRISTMAS_LIGHT_PRESETS[id];
      for (const c of [p.background, p.hemisphere.skyColor, p.hemisphere.groundColor, p.ambient.color, p.key.color]) {
        expect(c, id).toMatch(HEX);
      }
      for (const o of [p, p.hemisphere, p.ambient, p.key]) expect(Object.isFrozen(o), id).toBe(true);
    }
    for (const o of [
      CHRISTMAS_PALETTE,
      CHRISTMAS_LIGHT_PRESETS,
      CHRISTMAS_SNOW_MATERIAL,
      CHRISTMAS_RING_PATH_MATERIAL,
      CHRISTMAS_PLAZA,
      CHRISTMAS_PLAZA.ringPath,
    ]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("LK2 DAY and NIGHT: the Loy key positions, a winter background and a snow-bounce ground fill", () => {
    expect(Object.keys(CHRISTMAS_LIGHT_PRESETS)).toEqual([...LIGHT_PRESET_IDS]);
    for (const id of LIGHT_PRESET_IDS) {
      const p = CHRISTMAS_LIGHT_PRESETS[id];
      // Pinned: the tree camera rig places the key light from these positions (equal to the Loy ones).
      expect(p.key.position, id).toEqual(LIGHT_PRESETS[id].key.position);
    }
    // DAY gets a winter sky; NIGHT deliberately reuses the shared night sky (spec decision 6).
    expect(CHRISTMAS_LIGHT_PRESETS.DAY.background).not.toBe(LIGHT_PRESETS.DAY.background);
    expect(CHRISTMAS_LIGHT_PRESETS.DAY.background).toBe(CHRISTMAS_PALETTE.daySky);
    expect(CHRISTMAS_LIGHT_PRESETS.NIGHT.background).toBe(CHRISTMAS_PALETTE.nightSky);
    expect(CHRISTMAS_LIGHT_PRESETS.DAY.hemisphere.groundColor).toBe(CHRISTMAS_PALETTE.snow);
    expect(CHRISTMAS_LIGHT_PRESETS.NIGHT.hemisphere.groundColor).toBe(CHRISTMAS_PALETTE.nightSnowBounce);
  });

  it("LK3 lit snow stays in the tone-mapping linear range; snow and ring path stay readable in both presets", () => {
    const snowUp = (id: (typeof LIGHT_PRESET_IDS)[number]) =>
      estimateLitLuminance(CHRISTMAS_PALETTE.snow, CHRISTMAS_LIGHT_PRESETS[id], UP);
    for (const id of LIGHT_PRESET_IDS) expect(snowUp(id), id).toBeLessThanOrEqual(CHRISTMAS_SNOW_MAX_LIT_LUMINANCE);
    expect(snowUp("NIGHT")).toBeLessThan(snowUp("DAY"));
    for (const id of LIGHT_PRESET_IDS) {
      for (const albedo of [CHRISTMAS_PALETTE.snow, CHRISTMAS_PALETTE.ringPath]) {
        for (const normal of [UP, SIDE]) {
          expect(estimateLitLuminance(albedo, CHRISTMAS_LIGHT_PRESETS[id], normal), `${id} ${albedo} ${normal.join(",")}`).toBeGreaterThanOrEqual(
            LOOK_MIN_LIT_LUMINANCE,
          );
        }
      }
    }
  });

  it("LK4 the plaza fits around the tree, inside the snow ground", () => {
    const inner = CHRISTMAS_PLAZA.radius - CHRISTMAS_PLAZA.ringPath.width;
    expect(inner).toBeGreaterThan(TREE_RADIUS_MAX);
    expect(CHRISTMAS_TREE_LOOK.trunkRadius + 2 * CHRISTMAS_GIFT_PILE_RESERVATION.footprintRadius).toBeLessThan(inner);
    expect(CHRISTMAS_PLAZA.radius).toBeLessThan(CHRISTMAS_SNOW_GROUND.radius);
    expect(CHRISTMAS_PLAZA.ringPath.liftY).toBeGreaterThan(0);
    expect(Number.isInteger(CHRISTMAS_PLAZA.ringPath.segments)).toBe(true);
    expect(CHRISTMAS_PLAZA.ringPath.segments).toBeGreaterThanOrEqual(3);
  });

  it("LK5 the snow ground uses the snow material; snow and ring path albedos are not too dark", () => {
    expect(CHRISTMAS_SNOW_GROUND.material).toBe(CHRISTMAS_SNOW_MATERIAL);
    expect(CHRISTMAS_PLAZA.ringPath.material).toBe(CHRISTMAS_RING_PATH_MATERIAL);
    for (const hex of [CHRISTMAS_PALETTE.snow, CHRISTMAS_PALETTE.ringPath]) {
      expect(relativeLuminance(hex), hex).toBeGreaterThanOrEqual(LOOK_MIN_ALBEDO_LUMINANCE);
    }
  });
});
