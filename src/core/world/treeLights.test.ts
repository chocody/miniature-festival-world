// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE_GARLAND as SPEC } from "@/config/events/christmas.lights.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { slotsOfBand, treeCoordToWorld, treeTierGeometry } from "./growingTree";
import { garlandBulbPosition, garlandPointInto, maxTreeSwags, treeGarlands } from "./treeLights";

const point = () => ({ x: 0, y: 0, z: 0 });
const N = 4;
const GARLANDS = treeGarlands(CHRISTMAS_TREE, [2, 1, 3], N);

describe("tree lights layout (MFW-169)", () => {
  it("TG1 one garland per tier of the bands, top-down", () => {
    expect(GARLANDS.map((g) => g.tierId)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(GARLANDS.map((g) => g.swags)).toEqual([4, 7, 9, 12, 14, 14, 14, 14, 14, 14, 14]);
  });

  it("TG2 every point is just outside its cone, within the sag below the pins and above the rim, and the ring closes", () => {
    for (const g of GARLANDS) {
      const p = point();
      for (let s = 0; s < g.swags; s += 1 / 8) {
        garlandPointInto(g, s, SPEC, p);
        const above = p.y - g.tier.baseY;
        expect(above).toBeGreaterThan(0);
        expect(above).toBeLessThanOrEqual(SPEC.pinHeight + 1e-9);
        expect(above).toBeGreaterThanOrEqual(SPEC.pinHeight - SPEC.sag - 1e-9);
        const cone = g.tier.bottomRadius + ((g.tier.topRadius - g.tier.bottomRadius) * above) / g.tier.height;
        expect(Math.hypot(p.x, p.z) - cone).toBeCloseTo(SPEC.surfaceOffset, 9);
      }
      const start = point();
      garlandPointInto(g, 0, SPEC, start);
      garlandPointInto(g, g.swags, SPEC, p);
      for (const k of ["x", "y", "z"] as const) expect(p[k]).toBeCloseTo(start[k], 9);
    }
  });

  it("TG3 the pins are at the angles of the lowest ornament row and no bulb sits on one", () => {
    const g = GARLANDS[5];
    const lowest = slotsOfBand(CHRISTMAS_TREE, 2).filter((c) => c.tierId === g.tierId && c.heightRatio < 0.5);
    expect(lowest).toHaveLength(g.swags);
    lowest.forEach((slot, k) => {
      const at = treeCoordToWorld(CHRISTMAS_TREE, slot, N);
      const pin = point();
      garlandPointInto(g, k, SPEC, pin);
      expect(Math.atan2(pin.x, pin.z)).toBeCloseTo(Math.atan2(at.x, at.z), 9);
      expect(pin.y - g.tier.baseY).toBeCloseTo(SPEC.pinHeight, 9);
    });
    for (const perSwag of [1, 2, 3]) {
      for (let k = 0; k < perSwag * 2; k++) {
        const u = garlandBulbPosition(k, perSwag) % 1;
        expect(Math.min(u, 1 - u)).toBeGreaterThanOrEqual(1 / (2 * perSwag) - 1e-9);
      }
    }
  });

  it("TG4 a new band raises every garland by exactly the growth and changes nothing else", () => {
    const grown = treeGarlands(CHRISTMAS_TREE, [1, 2, 3], N + 1);
    const rise = treeTierGeometry(CHRISTMAS_TREE, 0, N + 1).baseY - treeTierGeometry(CHRISTMAS_TREE, 0, N).baseY;
    grown.forEach((g, i) => {
      const a = point();
      const b = point();
      garlandPointInto(GARLANDS[i], 0.3, SPEC, a);
      garlandPointInto(g, 0.3, SPEC, b);
      expect([b.x, b.z]).toEqual([a.x, a.z]);
      expect(b.y - a.y).toBeCloseTo(rise, 9);
    });
  });

  it("TG5 maxTreeSwags covers the largest window", () => {
    const count = (bands: number[]) => treeGarlands(CHRISTMAS_TREE, bands, 12).reduce((sum, g) => sum + g.swags, 0);
    expect(maxTreeSwags(CHRISTMAS_TREE, 5)).toBe(214);
    expect(count([1, 2, 3, 4, 5])).toBe(214);
    expect(count([4, 5, 6, 7, 8])).toBeLessThanOrEqual(214);
  });
});
