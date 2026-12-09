// @vitest-environment node
import { describe, expect, it } from "vitest";
import { resolveHouseFeatures as fromHouseFeatures } from "./houseFeatures";
import { resolveHouseFeatures as fromRiver } from "./riverEnvironment";
import { buildRingVillageLayout, evenRingPlacements, ringPlacementTransform, ringVillagers, type RingVillageDefinition } from "./ringVillage";

const DEF: RingVillageDefinition = {
  houses: [
    { angleDeg: 0, radius: 4, scale: 1 },
    { angleDeg: 90, radius: 4, scale: 2 },
  ],
  houseWindows: [
    { x: 0.1, y: 0.2, z: 0.3 },
    { x: -0.1, y: 0.2, z: 0.3, yawRad: Math.PI },
    { x: 0, y: 0.1, z: -0.3 },
    { x: 0.3, y: 0.1, z: 0 },
    { x: -0.3, y: 0.1, z: 0 },
  ],
  pines: [
    { angleDeg: 45, radius: 5, scale: 2 },
    { angleDeg: 225, radius: 5, scale: 1 },
    { angleDeg: 300, radius: 5, scale: 1 },
  ],
  pineClumps: [
    { y: 0.45, radius: 0.3 },
    { y: 0.7, radius: 0.22 },
  ],
  pineSnowCap: { y: 0.88, radius: 0.15 },
  lamps: [{ angleDeg: 10, radius: 3, scale: 1 }],
  villagers: [
    { angleDeg: 0, radius: 2.8, scale: 1, hat: false },
    { angleDeg: 60, radius: 2.8, scale: 1, hat: true },
    { angleDeg: 120, radius: 2.8, scale: 1, hat: false },
    { angleDeg: 180, radius: 2.8, scale: 1, hat: true },
    { angleDeg: 240, radius: 2.8, scale: 1, hat: false },
    { angleDeg: 300, radius: 2.8, scale: 1, hat: true },
  ],
  snowmen: [{ angleDeg: 35, radius: 3.6, scale: 0.4 }],
};

describe("ring village (MFW-105)", () => {
  it("RV1 position on the ring, yaw OUT = a, AXIS = a + π, scale kept", () => {
    const out = ringPlacementTransform({ angleDeg: 90, radius: 2, scale: 1.5 }, 0, "OUT");
    expect(out.position.x).toBeCloseTo(2, 12);
    expect(out.position.y).toBe(0);
    expect(out.position.z).toBeCloseTo(0, 12);
    expect(out.yawRad).toBeCloseTo(Math.PI / 2, 12);
    expect(out.scale).toBe(1.5);
    expect(ringPlacementTransform({ angleDeg: 90, radius: 2, scale: 1.5 }, 0, "AXIS").yawRad).toBeCloseTo((3 * Math.PI) / 2, 12);
    const front = ringPlacementTransform({ angleDeg: 0, radius: 3, scale: 1 }, 0.25, "OUT");
    expect(front.position).toEqual({ x: 0, y: 0.25, z: 3 });
    expect(front.yawRad).toBe(0);
  });

  it("RV2 counts, kinds facing and the pine clump transforms", () => {
    const layout = buildRingVillageLayout(DEF, -1);
    expect(layout.houses).toHaveLength(2);
    expect(layout.houseWindows).toHaveLength(2 * 5);
    expect(layout.pineTrunks).toHaveLength(3);
    expect(layout.pineClumps).toHaveLength(3 * 2);
    expect(layout.pineSnowCaps).toHaveLength(3);
    expect(layout.lamps).toHaveLength(1);
    expect(layout.snowmen).toHaveLength(1);
    expect(layout.houses[1].yawRad).toBeCloseTo(Math.PI / 2 + Math.PI, 12); // AXIS
    expect(layout.lamps[0].yawRad).toBeCloseTo((10 * Math.PI) / 180, 12); // OUT
    expect(layout.snowmen[0].yawRad).toBeCloseTo((35 * Math.PI) / 180, 12); // OUT
    expect(layout.houseWindows).toEqual(fromHouseFeatures(layout.houses, DEF.houseWindows));
    const s = 2;
    const trunk = layout.pineTrunks[0];
    const clump = layout.pineClumps[0];
    expect(trunk.yawRad).toBeCloseTo(Math.PI / 4, 12);
    expect(clump.position.x).toBe(trunk.position.x);
    expect(clump.position.z).toBe(trunk.position.z);
    expect(clump.position.y).toBeCloseTo(-1 + 0.45 * s, 12);
    expect(clump.scale).toBeCloseTo(0.3 * s, 12);
    expect(clump.yawRad).toBe(trunk.yawRad);
    expect(layout.pineClumps[1].position.y).toBeCloseTo(-1 + 0.7 * s, 12);
    expect(layout.pineSnowCaps[0].position.y).toBeCloseTo(-1 + 0.88 * s, 12);
    expect(layout.pineSnowCaps[0].scale).toBeCloseTo(0.15 * s, 12);
    expect(Object.isFrozen(layout)).toBe(true);
    expect(Object.isFrozen(layout.pineClumps)).toBe(true);
  });

  it("RV3 ringVillagers: the first count, their hats; a bad count throws", () => {
    const four = ringVillagers(DEF, 0, 4);
    expect(four.bodies).toHaveLength(4);
    expect(four.hats).toEqual([four.bodies[1], four.bodies[3]]);
    expect(four.bodies[0].yawRad).toBeCloseTo(Math.PI, 12); // AXIS
    expect(four.bodies[2]).toEqual(ringPlacementTransform(DEF.villagers[2], 0, "AXIS"));
    expect(ringVillagers(DEF, 0, 6).hats).toHaveLength(3);
    const none = ringVillagers(DEF, 0, 0);
    expect(none.bodies).toEqual([]);
    expect(none.hats).toEqual([]);
    for (const bad of [7, -1, 1.5]) expect(() => ringVillagers(DEF, 0, bad), String(bad)).toThrow(RangeError);
  });

  it("RV4 a zero radius, a negative scale or a NaN angle throws", () => {
    expect(() => ringPlacementTransform({ angleDeg: 0, radius: 0, scale: 1 }, 0, "OUT")).toThrow(RangeError);
    expect(() => ringPlacementTransform({ angleDeg: 0, radius: 1, scale: -1 }, 0, "OUT")).toThrow(RangeError);
    expect(() => ringPlacementTransform({ angleDeg: Number.NaN, radius: 1, scale: 1 }, 0, "OUT")).toThrow(RangeError);
    expect(() => buildRingVillageLayout({ ...DEF, lamps: [{ angleDeg: 0, radius: 0, scale: 1 }] }, 0)).toThrow(RangeError);
    expect(() => buildRingVillageLayout({ ...DEF, villagers: [{ angleDeg: Number.NaN, radius: 1, scale: 1, hat: false }] }, 0)).toThrow(
      RangeError,
    );
  });

  it("RV5 riverEnvironment re-exports the moved resolveHouseFeatures (same function)", () => {
    expect(fromRiver).toBe(fromHouseFeatures);
  });

  it("RV6 evenRingPlacements: evenly spaced, frozen; a bad count or radius throws", () => {
    const ring = evenRingPlacements(4, 10, 2, 1.5);
    expect(ring.map((p) => p.angleDeg)).toEqual([10, 100, 190, 280]);
    for (const p of ring) {
      expect(p.radius).toBe(2);
      expect(p.scale).toBe(1.5);
      expect(Object.isFrozen(p)).toBe(true);
    }
    expect(Object.isFrozen(ring)).toBe(true);
    for (const bad of [0, 2.5]) expect(() => evenRingPlacements(bad, 0, 2, 1), String(bad)).toThrow(RangeError);
    expect(() => evenRingPlacements(4, 0, 0, 1)).toThrow(RangeError);
  });
});
