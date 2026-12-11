// @vitest-environment node
import { describe, expect, it } from "vitest";
import { LOOK_PALETTE } from "@/config/look.config";
import { VILLAGE_HOUSE_ROOF_GEOMETRY, VILLAGE_HOUSE_ROOF_Y_OFFSET, VILLAGE_HOUSE_WINDOWS } from "@/config/villageParts.config";
import { CHRISTMAS_PLAZA } from "./christmas.look.config";
import { CHRISTMAS_INNER_RING_COUNTS, CHRISTMAS_VILLAGE } from "./christmas.village.config";
import { NEW_YEAR_PALETTE, NEW_YEAR_PLAZA } from "./newYear.look.config";
import {
  NEW_YEAR_VILLAGE,
  NEW_YEAR_VILLAGE_PART_SCALE,
  NEW_YEAR_VILLAGE_ROOF_MATERIAL,
  NEW_YEAR_VILLAGE_ROOF_PART,
  NEW_YEAR_VILLAGE_SIGN_GAP,
  NEW_YEAR_VILLAGE_SKY_GAP,
} from "./newYear.village.config";

const angles = (ring: readonly { angleDeg: number }[]) => ring.map((p) => p.angleDeg);
const without = <T,>(ring: readonly T[], gap: readonly number[]) => ring.filter((_, i) => !gap.includes(i));

describe("new year village config (MFW-136)", () => {
  it("NVC1 reuses the 16.19 rings: same angles, scale, hats and offsets from the plaza edge", () => {
    // MFW-158: Christmas grew outer rings; New Year mirrors the 16.19 inner rings only.
    const C = {
      ...CHRISTMAS_VILLAGE,
      houses: CHRISTMAS_VILLAGE.houses.slice(0, CHRISTMAS_INNER_RING_COUNTS.houses),
      pines: CHRISTMAS_VILLAGE.pines.slice(0, CHRISTMAS_INNER_RING_COUNTS.pines),
    };
    const N = NEW_YEAR_VILLAGE;
    // MFW-165: the lamp behind the 2027 sign is left out.
    expect(angles(N.lamps)).toEqual(angles(without(C.lamps, NEW_YEAR_VILLAGE_SIGN_GAP.lamps)));
    expect(angles(N.villagers)).toEqual(angles(C.villagers));
    expect(N.villagers.map((v) => v.hat)).toEqual(C.villagers.map((v) => v.hat));
    expect(angles(N.houses)).toEqual(angles(without(C.houses, NEW_YEAR_VILLAGE_SKY_GAP.houses)));
    expect(angles(N.pines)).toEqual(angles(without(C.pines, NEW_YEAR_VILLAGE_SKY_GAP.pines)));
    for (const k of ["lamps", "villagers", "houses", "pines"] as const) {
      for (const p of N[k]) expect(p.scale).toBe(C[k][0].scale);
    }
    for (const k of ["lamps", "houses", "pines"] as const) {
      expect(N[k][0].radius - NEW_YEAR_PLAZA.radius).toBeCloseTo(C[k][0].radius - CHRISTMAS_PLAZA.radius, 12);
    }
    expect(N.villagers[0].radius).toBeCloseTo(NEW_YEAR_PLAZA.radius - NEW_YEAR_PLAZA.ringPath.width / 2, 12);
    expect(C.villagers[0].radius).toBeCloseTo(CHRISTMAS_PLAZA.radius - CHRISTMAS_PLAZA.ringPath.width / 2, 12);
    expect(N.pineClumps).toEqual(C.pineClumps);
    expect(N.pineSnowCap).toEqual(C.pineSnowCap);
    expect(N.houseWindows).toBe(VILLAGE_HOUSE_WINDOWS);
    expect(N.snowmen).toEqual([]);
  });

  it("NVC2 the pinned layout, scale 1.3, frozen", () => {
    const N = NEW_YEAR_VILLAGE;
    const close = (got: readonly number[], want: readonly number[]) => {
      expect(got).toHaveLength(want.length);
      got.forEach((g, i) => expect(g).toBeCloseTo(want[i], 12));
    };
    close(angles(N.houses), [22.5, 67.5, 112.5, 247.5, 292.5, 337.5]);
    close(angles(N.pines), [0, 45, 90, 270, 315]);
    close(angles(N.lamps), [0, 45, 90, 135, 225, 270, 315]);
    close(angles(N.villagers), [10, 70, 130, 190, 250, 310]);
    expect(N.villagers.map((v) => v.hat)).toEqual([false, true, false, true, false, true]);
    for (const p of N.houses) expect(p.radius).toBeCloseTo(4.0, 12);
    for (const p of N.pines) expect(p.radius).toBeCloseTo(4.5, 12);
    for (const p of N.lamps) expect(p.radius).toBeCloseTo(2.85, 12);
    for (const p of N.villagers) expect(p.radius).toBeCloseTo(2.425, 12);
    expect(NEW_YEAR_VILLAGE_PART_SCALE).toBe(1.3);
    for (const p of [...N.houses, ...N.pines, ...N.lamps, ...N.villagers]) {
      expect(p.scale).toBe(1.3);
      expect(Object.isFrozen(p)).toBe(true);
    }
    for (const k of ["houses", "pines", "lamps", "villagers", "pineClumps", "snowmen"] as const) expect(Object.isFrozen(N[k]), k).toBe(true);
    expect(Object.isFrozen(N)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_VILLAGE_SKY_GAP)).toBe(true);
  });

  it("NVC3 the roof part: the owner roof geometry in a plain matte teal, not the clay", () => {
    const part = NEW_YEAR_VILLAGE_ROOF_PART;
    expect(part.geometry).toBe(VILLAGE_HOUSE_ROOF_GEOMETRY);
    expect(part.yOffset).toBe(VILLAGE_HOUSE_ROOF_Y_OFFSET);
    expect(part.material).toBe(NEW_YEAR_VILLAGE_ROOF_MATERIAL);
    expect(part.material.color).toBe(LOOK_PALETTE.roofTeal);
    expect(part.material.color).not.toBe(NEW_YEAR_PALETTE.clay);
    expect(part.material.emissive).toBeUndefined();
    expect(part.material.roughness).toBe(1);
    expect(part.material.metalness).toBe(0);
    expect(Object.isFrozen(part)).toBe(true);
    expect(Object.isFrozen(part.material)).toBe(true);
  });
});
