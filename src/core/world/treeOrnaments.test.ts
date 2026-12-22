// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ORNAMENT_WORLD_SCALE } from "@/config/ornamentModels.config";
import { QUALITY_TIERS } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { TREE_RENDERED_BAND_MAX } from "@/config/events/christmas.ornaments.config";
import { cylindricalSurfaceNormal, type NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import type { PublicCreation } from "@/services/api/creationTypes";
import { slotsOfBand, treeCoordToWorld, treeTierGeometry, treeWorldToCoord } from "./growingTree";
import { growingTreeLayout } from "./growingTreeLayout";
import {
  bandOrnamentPlacements,
  collectOrnamentInstances,
  findOrnamentInstance,
  findTreeOrnamentAngleDeg,
  findTreeOrnamentCoord,
  ornamentBands,
  treeSlotPlacement,
  treeTierBaseYs,
  writeTreeOrnamentMatrix,
  writeTreeOrnamentMatrixPosed,
  type TreeOrnamentPlacement,
  type TreeOrnamentPose,
} from "./treeOrnaments";

const TREE = CHRISTMAS_TREE;
const HOOK = Object.freeze({ x: 0, y: 0.85, z: 0 });

function item(id: string, zoneId: number, coord: unknown, appearance: unknown = { design: "ball_01" }): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId,
    appearance: appearance as PublicCreation["appearance"],
    coord: coord as PublicCreation["coord"],
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}

/** One item per slot of band b, designs cycling. */
function fullBand(b: number, prefix = `b${b}`): PublicCreation[] {
  return slotsOfBand(TREE, b).map((c, i) => item(`${prefix}-${i}`, b, { ...c }, { design: ORNAMENT_DESIGN_IDS[i % 6] }));
}

/** M·v (column-major) for a point v. */
function apply(m: ArrayLike<number>, o: number, v: { x: number; y: number; z: number }) {
  return {
    x: m[o] * v.x + m[o + 4] * v.y + m[o + 8] * v.z + m[o + 12],
    y: m[o + 1] * v.x + m[o + 5] * v.y + m[o + 9] * v.z + m[o + 13],
    z: m[o + 2] * v.x + m[o + 6] * v.y + m[o + 10] * v.z + m[o + 14],
  };
}
const col = (m: ArrayLike<number>, c: number) => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]] as const;
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: readonly number[]) => Math.sqrt(dot(a, a));
const angleDiff = (a: number, b: number) => {
  const d = (((a - b) % 360) + 360) % 360;
  return Math.min(d, 360 - d);
};

function matrixOf(p: TreeOrnamentPlacement, n: number, hook = HOOK, scale = ORNAMENT_WORLD_SCALE): Float32Array {
  const out = new Float32Array(16);
  writeTreeOrnamentMatrix(out, 0, p, treeTierGeometry(TREE, p.tierId, n).baseY, scale, hook);
  return out;
}

describe("bandOrnamentPlacements (MFW-104)", () => {
  it("TO1 keeps valid items in order and drops bad ones without throwing; an invalid band throws", () => {
    const [s0, s1, s2] = slotsOfBand(TREE, 2);
    const items = [
      item("a", 2, { ...s0 }, { design: "bell_01" }),
      item("spline", 2, { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0.5, speedFactor: 1, lateralOffset: 0 }),
      item("tier0", 2, { mode: "CYLINDRICAL_SURFACE", tierId: 0, angleDeg: 45, heightRatio: 0.375 }),
      item("lotus", 2, { ...s1 }, { design: "lotus_bud_01" }),
      item("extra-x", 2, { ...s1, x: 1 }),
      item("nan", 2, { ...s1, heightRatio: Number.NaN }),
      item("b", 2, { ...s2 }, { design: "gift_01" }),
    ];
    const got = bandOrnamentPlacements(TREE, 2, items);
    expect(got.map((p) => [p.id, p.design, p.tierId])).toEqual([
      ["a", "bell_01", s0.tierId],
      ["b", "gift_01", s2.tierId],
    ]);
    expect(() => bandOrnamentPlacements(TREE, 0, items)).toThrow(RangeError);
  });

  it("TO2 at most ZONE_ITEM_CAP (80) per band: the first 80", () => {
    const slots = slotsOfBand(TREE, 2);
    const items = Array.from({ length: 100 }, (_, i) => item(`i${i}`, 2, { ...slots[i % slots.length] }));
    const got = bandOrnamentPlacements(TREE, 2, items);
    expect(got).toHaveLength(80);
    expect(got.map((p) => p.id)).toEqual(items.slice(0, 80).map((x) => x.id));
  });

  it("TO3 memoized per array; normal = the frustum normal; u is the unit up minus its normal part", () => {
    const items = fullBand(2);
    const a = bandOrnamentPlacements(TREE, 2, items);
    expect(bandOrnamentPlacements(TREE, 2, items)).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    const copy = bandOrnamentPlacements(TREE, 2, [...items]);
    expect(copy).not.toBe(a);
    expect(copy).toEqual(a);
    for (const b of [1, 2, 12]) {
      const slots = slotsOfBand(TREE, b);
      const placements = bandOrnamentPlacements(TREE, b, fullBand(b));
      expect(placements).toHaveLength(slots.length);
      placements.forEach((p, i) => {
        const want = cylindricalSurfaceNormal(slots[i], treeTierGeometry(TREE, slots[i].tierId, 12));
        expect(Math.abs(p.nx - want.x)).toBeLessThan(1e-12);
        expect(Math.abs(p.ny - want.y)).toBeLessThan(1e-12);
        expect(Math.abs(p.nz - want.z)).toBeLessThan(1e-12);
        expect(Math.abs(Math.hypot(p.ux, p.uy, p.uz) - 1)).toBeLessThan(1e-12);
        expect(Math.abs(p.ux * p.nx + p.uy * p.ny + p.uz * p.nz)).toBeLessThan(1e-12);
        expect(p.uy).toBeGreaterThan(0);
      });
    }
  });
});

describe("writeTreeOrnamentMatrix (MFW-104, invariant B round trip)", () => {
  it("TO4 the hook lands on treeCoordToWorld; treeWorldToCoord returns the slot", () => {
    const cases: [number, number[], number][] = [
      [12, [1, 2, 12], 1e-5],
      [250, [1, 250], 5e-4],
    ];
    for (const [n, bands, tol] of cases) {
      for (const b of bands) {
        const slots = slotsOfBand(TREE, b);
        bandOrnamentPlacements(TREE, b, fullBand(b)).forEach((p, i) => {
          const m = matrixOf(p, n);
          const got = apply(m, 0, HOOK);
          const want = treeCoordToWorld(TREE, slots[i], n);
          expect(Math.abs(got.x - want.x)).toBeLessThan(tol);
          expect(Math.abs(got.y - want.y)).toBeLessThan(tol);
          expect(Math.abs(got.z - want.z)).toBeLessThan(tol);
          const back = treeWorldToCoord(TREE, got, n) as NormalizedCylindricalCoord;
          expect(back).not.toBeNull();
          expect(back.tierId).toBe(slots[i].tierId);
          expect(angleDiff(back.angleDeg, slots[i].angleDeg)).toBeLessThan(1e-3);
          expect(Math.abs(back.heightRatio - slots[i].heightRatio)).toBeLessThan(1e-4);
        });
      }
    }
  });

  it("TO5 locked scale, +Z = normal, orthogonal right-handed basis; only element 13 depends on N", () => {
    for (const b of [1, 2, 12]) {
      for (const p of bandOrnamentPlacements(TREE, b, fullBand(b))) {
        const m = matrixOf(p, 12);
        const [c0, c1, c2] = [col(m, 0), col(m, 1), col(m, 2)];
        for (const c of [c0, c1, c2]) expect(Math.abs(len(c) - ORNAMENT_WORLD_SCALE)).toBeLessThan(1e-6);
        const z = c2.map((v) => v / len(c2));
        expect(Math.abs(z[0] - p.nx)).toBeLessThan(1e-6);
        expect(Math.abs(z[1] - p.ny)).toBeLessThan(1e-6);
        expect(Math.abs(z[2] - p.nz)).toBeLessThan(1e-6);
        expect(Math.abs(dot(c0, c1))).toBeLessThan(1e-6);
        expect(Math.abs(dot(c0, c2))).toBeLessThan(1e-6);
        expect(Math.abs(dot(c1, c2))).toBeLessThan(1e-6);
        const det =
          c0[0] * (c1[1] * c2[2] - c1[2] * c2[1]) - c1[0] * (c0[1] * c2[2] - c0[2] * c2[1]) + c2[0] * (c0[1] * c1[2] - c0[2] * c1[1]);
        expect(det).toBeGreaterThan(0);
        expect([m[3], m[7], m[11], m[15]]).toEqual([0, 0, 0, 1]);
      }
    }
    // A band-1 placement exists in a tree of 1, 12 and 250 bands: only element 13 (world Y) changes.
    const p = bandOrnamentPlacements(TREE, 1, fullBand(1))[0];
    const ms = [1, 12, 250].map((n) => matrixOf(p, n));
    for (let k = 0; k < 16; k++) {
      if (k === 13) continue;
      expect(ms[1][k]).toBe(ms[0][k]);
      expect(ms[2][k]).toBe(ms[0][k]);
    }
    expect(ms[1][13]).not.toBe(ms[0][13]);
    expect(ms[2][13]).not.toBe(ms[1][13]);
  });

  it("TO5b writes at the offset and allocates into the given buffer only", () => {
    const p = bandOrnamentPlacements(TREE, 2, fullBand(2))[3];
    const out = new Float32Array(48).fill(7);
    writeTreeOrnamentMatrix(out, 16, p, 10, ORNAMENT_WORLD_SCALE, HOOK);
    expect([...out.slice(0, 16)].every((v) => v === 7)).toBe(true);
    expect([...out.slice(32)].every((v) => v === 7)).toBe(true);
    const single = new Float32Array(16);
    writeTreeOrnamentMatrix(single, 0, p, 10, ORNAMENT_WORLD_SCALE, HOOK);
    expect([...out.slice(16, 32)]).toEqual([...single]);
  });
});

describe("writeTreeOrnamentMatrixPosed (MFW-108)", () => {
  const N = 12;
  const zero = (): TreeOrnamentPose => ({ from: null, fromTierBaseY: 0, blend: 1, out: 0, up: 0, swingRad: 0 });
  /** Float64 buffer (the writer only indexes it): tolerances below Float32 precision. */
  const f64 = () => new Float64Array(16) as unknown as Float32Array;
  const baseY = (p: TreeOrnamentPlacement) => treeTierGeometry(TREE, p.tierId, N).baseY;
  const slotP = (p: TreeOrnamentPlacement) => ({ x: p.x, y: baseY(p) + p.yAboveTierBase, z: p.z });
  const posed = (p: TreeOrnamentPlacement, pose: TreeOrnamentPose) => {
    const m = f64();
    writeTreeOrnamentMatrixPosed(m, 0, p, baseY(p), ORNAMENT_WORLD_SCALE, HOOK, pose);
    return m;
  };
  const near = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, tol: number) => {
    expect(Math.abs(a.x - b.x)).toBeLessThan(tol);
    expect(Math.abs(a.y - b.y)).toBeLessThan(tol);
    expect(Math.abs(a.z - b.z)).toBeLessThan(tol);
  };
  const band3 = () => bandOrnamentPlacements(TREE, 3, fullBand(3));

  it("TO9 a zero pose equals writeTreeOrnamentMatrix element-wise", () => {
    for (const p of band3()) {
      const a = new Float32Array(16);
      const b = new Float32Array(16);
      writeTreeOrnamentMatrix(a, 0, p, baseY(p), ORNAMENT_WORLD_SCALE, HOOK);
      writeTreeOrnamentMatrixPosed(b, 0, p, baseY(p), ORNAMENT_WORLD_SCALE, HOOK, zero());
      expect([...b]).toEqual([...a]);
    }
  });

  it("TO10 a swing keeps the hook on P and Z′; the basis stays orthogonal with length = scale", () => {
    const p = band3()[5];
    const m = posed(p, { ...zero(), swingRad: 0.3 });
    near(apply(m, 0, HOOK), slotP(p), 1e-9);
    const rest = posed(p, zero());
    for (let k = 8; k < 11; k++) expect(m[k]).toBe(rest[k]);
    const [c0, c1, c2] = [col(m, 0), col(m, 1), col(m, 2)];
    for (const c of [c0, c1, c2]) expect(Math.abs(len(c) - ORNAMENT_WORLD_SCALE)).toBeLessThan(1e-9);
    expect(Math.abs(dot(c0, c1))).toBeLessThan(1e-12);
    expect(Math.abs(dot(c0, c2))).toBeLessThan(1e-12);
    expect(Math.abs(dot(c1, c2))).toBeLessThan(1e-12);
    expect(Math.abs(c0[0] - rest[0])).toBeGreaterThan(1e-6); // it really rotated
  });

  it("TO11 out / up offsets; blend 0 = the from slot, blend 1 = the target", () => {
    const list = band3();
    const p = list[0];
    const q = list[list.length - 1];
    const P = slotP(p);
    near(apply(posed(p, { ...zero(), out: 0.4 }), 0, HOOK), { x: P.x + p.nx * 0.4, y: P.y + p.ny * 0.4, z: P.z + p.nz * 0.4 }, 1e-9);
    near(apply(posed(p, { ...zero(), up: 0.3 }), 0, HOOK), { x: P.x, y: P.y + 0.3, z: P.z }, 1e-9);
    const from0 = posed(p, { ...zero(), from: q, fromTierBaseY: baseY(q), blend: 0 });
    near(apply(from0, 0, HOOK), slotP(q), 1e-9);
    const z0 = col(from0, 2).map((v) => v / ORNAMENT_WORLD_SCALE);
    expect(Math.abs(z0[0] - q.nx)).toBeLessThan(1e-9);
    expect(Math.abs(z0[1] - q.ny)).toBeLessThan(1e-9);
    expect(Math.abs(z0[2] - q.nz)).toBeLessThan(1e-9);
    const from1 = posed(p, { ...zero(), from: q, fromTierBaseY: baseY(q), blend: 1 });
    expect([...from1]).toEqual([...posed(p, zero())]);
  });
});

describe("ornamentBands (MFW-104)", () => {
  it("TO6 nearest bands of the streamed window, within the mounted tree bands", () => {
    expect(ornamentBands({ bandCount: 12, band: 12 }, 5)).toEqual([12, 11, 10]);
    expect(ornamentBands({ bandCount: 12, band: 12 }, 3)).toEqual([12, 11]);
    expect(ornamentBands({ bandCount: 12, band: 3 }, 3)).toEqual([3, 2, 4]);
    expect(ornamentBands({ bandCount: 12, band: 3 }, 5)).toEqual([3, 2, 4, 1, 5]);
    expect(ornamentBands({ bandCount: 1, band: 1 }, 3)).toEqual([1]);
    expect(() => ornamentBands({ bandCount: 12, band: 12 }, 0)).toThrow(RangeError);
    expect(() => ornamentBands({ bandCount: 12, band: 12 }, 2.5)).toThrow(RangeError);
    for (let n = 1; n <= 12; n++) {
      for (let b = 1; b <= n; b++) {
        const mounted = growingTreeLayout(TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT).mountedBands;
        for (const t of QUALITY_TIERS) {
          for (const x of ornamentBands({ bandCount: n, band: b }, TREE_RENDERED_BAND_MAX[t])) expect(mounted).toContain(x);
        }
      }
    }
  });
});

describe("collectOrnamentInstances / treeTierBaseYs (MFW-104)", () => {
  it("TO7 one list per design, ordered by band then placement; a band without items contributes nothing", () => {
    const s12 = slotsOfBand(TREE, 12);
    const s11 = slotsOfBand(TREE, 11);
    const band12 = ORNAMENT_DESIGN_IDS.map((d, i) => item(`b12-${i}`, 12, { ...s12[i] }, { design: d }));
    const band11 = [0, 1].map((i) => item(`b11-${i}`, 11, { ...s11[i] }, { design: "ball_01" as OrnamentDesignId }));
    const plan = collectOrnamentInstances(TREE, [12, 11], { 12: band12, 11: band11 });
    expect(plan.byDesign.ball_01.map((p) => p.id)).toEqual(["b12-0", "b11-0", "b11-1"]);
    expect(Object.keys(plan.byDesign).sort()).toEqual([...ORNAMENT_DESIGN_IDS].sort());
    for (const d of ORNAMENT_DESIGN_IDS.slice(1)) expect(plan.byDesign[d]).toHaveLength(1);
    expect(plan.total).toBe(8);
    expect(plan.bands).toEqual([12, 11]);
    const missing = collectOrnamentInstances(TREE, [12, 11], { 12: band12 });
    expect(missing.total).toBe(6);
    expect(missing.byDesign.ball_01.map((p) => p.id)).toEqual(["b12-0"]);
    expect(collectOrnamentInstances(TREE, [10], { 12: band12 }).total).toBe(0);
  });

  it("TO8 treeTierBaseYs covers every tier of the bands at N", () => {
    const ys = treeTierBaseYs(TREE, [12, 11], 12);
    expect(ys.size).toBe(6);
    for (const [t, y] of ys) expect(y).toBe(treeTierGeometry(TREE, t, 12).baseY);
  });
});

describe("treeSlotPlacement (MFW-107)", () => {
  it("TO-H1 equals the bandOrnamentPlacements entry of the same item", () => {
    for (const b of [1, 3]) {
      const items = fullBand(b, `to-h1-${b}`);
      const placements = bandOrnamentPlacements(TREE, b, items);
      items.forEach((it, i) => {
        const coord = it.coord as NormalizedCylindricalCoord;
        expect(treeSlotPlacement(TREE, coord, it.id, placements[i].design)).toEqual(placements[i]);
      });
    }
  });
});

describe("Find My lookups (MFW-111)", () => {
  it("TO-F1 findTreeOrnamentAngleDeg reads the cylindrical angle; anything else is null", () => {
    const slot = slotsOfBand(TREE, 2)[0];
    const items = [
      item("a", 2, { ...slot, angleDeg: 195 }),
      item("spline", 2, { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0.5, speedFactor: 1, lateralOffset: 0 }),
      item("bad", 2, { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg: 10, heightRatio: 7 }),
    ];
    expect(findTreeOrnamentAngleDeg(items, "a")).toBe(195);
    expect(findTreeOrnamentAngleDeg(items, "nope")).toBeNull();
    expect(findTreeOrnamentAngleDeg(undefined, "a")).toBeNull();
    expect(findTreeOrnamentAngleDeg(items, "spline")).toBeNull();
    expect(findTreeOrnamentAngleDeg(items, "bad")).toBeNull();
    // MFW-170: the whole coord.
    expect(findTreeOrnamentCoord(items, "a")).toEqual({ ...slot, angleDeg: 195 });
    for (const id of ["nope", "spline", "bad"]) expect(findTreeOrnamentCoord(items, id)).toBeNull();
  });

  it("TO-F2 findOrnamentInstance returns the plan's design / index / placement for every id; unknown -> null", () => {
    const items = slotsOfBand(TREE, 2)
      .slice(0, 12)
      .map((c, i) => item(`f-${i}`, 2, { ...c }, { design: ORNAMENT_DESIGN_IDS[i % 3] }));
    expect(items).toHaveLength(12);
    const plan = collectOrnamentInstances(TREE, [2], { 2: items });
    expect(plan.total).toBe(12);
    for (const x of items) {
      const r = findOrnamentInstance(plan, x.id);
      expect(r).not.toBeNull();
      expect(plan.byDesign[r!.design][r!.index].id).toBe(x.id);
      expect(r!.placement).toBe(plan.byDesign[r!.design][r!.index]);
    }
    expect(findOrnamentInstance(plan, "unknown")).toBeNull();
  });
});
