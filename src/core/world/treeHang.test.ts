// @vitest-environment node
import { describe, expect, it } from "vitest";
import { HANG_HIT_TOLERANCE } from "@/config/events/christmas.hang.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import {
  cylindricalSurfaceNormal,
  worldToCylindricalCoord,
  type NormalizedCylindricalCoord,
} from "@/core/coordinates/CylindricalCoord";
import type { PublicCreation } from "@/services/api/creationTypes";
import {
  bandHeight,
  bandOfTier,
  nearestFreeSlot,
  slotsOfBand,
  tierDepthFromTop,
  tiersOfBand,
  treeCoordToWorld,
  treeSlotKey,
  treeTierGeometry,
  treeWorldToCoord,
} from "./growingTree";
import {
  createHangSlotPicker,
  createTreeRayTargets,
  hangAngleDeg,
  intersectTreeRay,
  occupiedTreeCoords,
  openHangBand,
  resolveHangTap,
  treeFreeSlots,
  type TreeRayHit,
} from "./treeHang";

const TREE = CHRISTMAS_TREE;

function item(id: string, zoneId: number, coord: unknown): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId,
    appearance: { design: "ball_01" },
    coord: coord as PublicCreation["coord"],
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}
const onSlot = (band: number, i: number) => item(`b${band}-${i}`, band, { ...slotsOfBand(TREE, band)[i] });
const fullBand = (band: number) => slotsOfBand(TREE, band).map((_, i) => onSlot(band, i));
const topYOf = (n: number) => {
  const g = treeTierGeometry(TREE, 0, n);
  return g.baseY + g.height;
};
const newHit = (): TreeRayHit => ({ x: 0, y: 0, z: 0, tierId: -1 });

describe("treeFreeSlots (MFW-107)", () => {
  it("TH1 the band's lattice minus its snapped occupants; others ignored; memoized; undefined → all", () => {
    const all = slotsOfBand(TREE, 3);
    expect(treeFreeSlots(TREE, 3, [])).toEqual(all);
    const two = [onSlot(3, 0), onSlot(3, 5)];
    const free = treeFreeSlots(TREE, 3, two);
    expect(free).toHaveLength(all.length - 2);
    const keys = new Set(free.map(treeSlotKey));
    expect(keys.has(treeSlotKey(all[0]))).toBe(false);
    expect(keys.has(treeSlotKey(all[5]))).toBe(false);
    expect(Object.isFrozen(free)).toBe(true);
    expect(treeFreeSlots(TREE, 3, two)).toBe(free);

    const off = [item("off", 3, { ...all[2], angleDeg: all[2].angleDeg + 1 })];
    const offFree = treeFreeSlots(TREE, 3, off);
    expect(offFree).toHaveLength(all.length - 1);
    expect(offFree.map(treeSlotKey)).not.toContain(treeSlotKey(all[2]));

    const ignored = [
      onSlot(2, 0),
      item("spline", 3, { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0.5, speedFactor: 1, lateralOffset: 0 }),
      item("bad", 3, { mode: "CYLINDRICAL_SURFACE", tierId: 8, angleDeg: 0 }),
      item("pos", 3, { ...all[1], x: 1 }),
    ];
    expect(treeFreeSlots(TREE, 3, ignored)).toHaveLength(all.length);
    expect(treeFreeSlots(TREE, 3, undefined)).toBe(all);
  });
});

describe("openHangBand (MFW-107)", () => {
  it("TH2 band N once loaded and not full, else a virtual N + 1, else null", () => {
    expect(openHangBand(TREE, 3, { 1: [], 2: [] })).toBeNull();
    expect(openHangBand(TREE, 3, { 3: [] })).toEqual({ band: 3, virtual: false });
    expect(openHangBand(TREE, 3, { 3: fullBand(3) })).toEqual({ band: 4, virtual: true });
    expect(openHangBand(TREE, 3, { 3: fullBand(3).slice(1) })).toEqual({ band: 3, virtual: false });
    expect(openHangBand(TREE, TREE.maxBands, { [TREE.maxBands]: fullBand(TREE.maxBands) })).toBeNull();
    expect(openHangBand(TREE, 1, { 1: [] })).toEqual({ band: 1, virtual: false });
  });
});

describe("createHangSlotPicker (MFW-107)", () => {
  it("TH3 picks the same slot as nearestFreeSlot over a grid of angles and depths (band 3, every 7th slot taken)", () => {
    const n = 4;
    const band = 3;
    const items = slotsOfBand(TREE, band)
      .map((_, i) => i)
      .filter((i) => i % 7 === 0)
      .map((i) => onSlot(band, i));
    const occupied = occupiedTreeCoords(items);
    const picker = createHangSlotPicker(TREE, band, treeFreeSlots(TREE, band, items));
    const top = tierDepthFromTop(TREE, tiersOfBand(TREE, band)[0]);
    const bottom = top + bandHeight(TREE, band);
    const topY = topYOf(n);
    let checked = 0;
    for (let angle = 0; angle < 360; angle += 5) {
      for (let depth = top - 1; depth <= bottom + 1; depth += 0.25) {
        const a = (angle * Math.PI) / 180;
        const candidate = treeWorldToCoord(TREE, { x: Math.sin(a), y: topY - depth, z: Math.cos(a) }, n);
        expect(candidate).not.toBeNull();
        const expected = nearestFreeSlot(TREE, candidate!, occupied, band);
        const i = picker.pick(angle, depth);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(treeSlotKey(picker.slots[i])).toBe(treeSlotKey(expected!));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(createHangSlotPicker(TREE, band, []).pick(0, top)).toBe(-1);
  });
});

describe("intersectTreeRay (MFW-107)", () => {
  it("TH4a a horizontal ray at mid-tier hits (0, y, r(y))", () => {
    const n = 3;
    const t = 7;
    const g = treeTierGeometry(TREE, t, n);
    const y = g.baseY + g.height / 2;
    const r = (g.bottomRadius + g.topRadius) / 2;
    const out = newHit();
    expect(intersectTreeRay(createTreeRayTargets(TREE, n, [2]), 0, y, 10, 0, 0, -1, out)).toBe(true);
    expect(Math.abs(out.x)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(out.y - y)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(out.z - r)).toBeLessThanOrEqual(1e-9);
    expect(out.tierId).toBe(t);
  });

  it("TH4b a ray beside the tree misses and leaves out unchanged", () => {
    const n = 3;
    const g = treeTierGeometry(TREE, 7, n);
    const out = { x: 11, y: 22, z: 33, tierId: 44 };
    expect(intersectTreeRay(createTreeRayTargets(TREE, n, [2]), 3, g.baseY + g.height / 2, 10, 0, 0, -1, out)).toBe(false);
    expect(out).toEqual({ x: 11, y: 22, z: 33, tierId: 44 });
  });

  it("TH4c a ray crossing several tiers stops at the smaller t", () => {
    const n = 3;
    const targets = createTreeRayTargets(TREE, n, [2, 3]);
    const x = 1.6;
    const down = newHit();
    expect(intersectTreeRay(targets, x, topYOf(n) + 5, 0, 0, -1, 0, down)).toBe(true);
    const first = tiersOfBand(TREE, 2)[0];
    expect(down.tierId).toBe(first);
    const g = treeTierGeometry(TREE, first, n);
    const yExpected = g.baseY + ((x - g.bottomRadius) / (g.topRadius - g.bottomRadius)) * g.height;
    expect(Math.abs(down.y - yExpected)).toBeLessThanOrEqual(1e-9);
    const up = newHit();
    expect(intersectTreeRay(targets, x, -5, 0, 0, 1, 0, up)).toBe(true);
    expect(up.tierId).toBe(tiersOfBand(TREE, 3)[2]);
  });

  it("TH4d round trip (B): a ray along −normal onto every band-2 slot hits it and maps back to the slot", () => {
    const n = 3;
    const targets = createTreeRayTargets(TREE, n, [1, 2, 3]);
    for (const s of slotsOfBand(TREE, 2)) {
      const tier = treeTierGeometry(TREE, s.tierId, n);
      const p = treeCoordToWorld(TREE, s, n);
      const nrm = cylindricalSurfaceNormal(s, tier);
      const out = newHit();
      const ok = intersectTreeRay(targets, p.x + 3 * nrm.x, p.y + 3 * nrm.y, p.z + 3 * nrm.z, -nrm.x, -nrm.y, -nrm.z, out);
      expect(ok).toBe(true);
      expect(out.tierId).toBe(s.tierId);
      expect(Math.abs(out.x - p.x)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(out.y - p.y)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(out.z - p.z)).toBeLessThanOrEqual(1e-9);
      const back = worldToCylindricalCoord(out, tier, HANG_HIT_TOLERANCE);
      expect(back).not.toBeNull();
      expect(back!.tierId).toBe(s.tierId);
      const da = Math.abs(back!.angleDeg - s.angleDeg);
      expect(Math.min(da, 360 - da)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(back!.heightRatio - s.heightRatio)).toBeLessThanOrEqual(1e-9);
    }
  });

  it("TH4e a vertical ray on the axis is false or finite, never NaN", () => {
    const targets = createTreeRayTargets(TREE, 3, [1, 2, 3]);
    const out = newHit();
    const ok = intersectTreeRay(targets, 0, -5, 0, 0, 1, 0, out);
    if (ok) for (const v of [out.x, out.y, out.z]) expect(Number.isFinite(v)).toBe(true);
    else expect(out).toEqual(newHit());
    expect([out.x, out.y, out.z].some(Number.isNaN)).toBe(false);
  });

  it("hangAngleDeg is atan2(x, z) in [0, 360)", () => {
    expect(hangAngleDeg(0, 1)).toBe(0);
    expect(hangAngleDeg(1, 0)).toBeCloseTo(90, 12);
    expect(hangAngleDeg(0, -1)).toBeCloseTo(180, 12);
    expect(hangAngleDeg(-1, 0)).toBeCloseTo(270, 12);
    expect(hangAngleDeg(-1e-300, 1)).toBeLessThan(360);
  });
});

describe("resolveHangTap (MFW-107)", () => {
  const n = 3;
  const band = 3;
  const hitOn = (coord: NormalizedCylindricalCoord, offset = 0): TreeRayHit => {
    const tier = treeTierGeometry(TREE, coord.tierId, n);
    const p = treeCoordToWorld(TREE, coord, n);
    const nrm = cylindricalSurfaceNormal(coord, tier);
    return { x: p.x + offset * nrm.x, y: p.y + offset * nrm.y, z: p.z + offset * nrm.z, tierId: coord.tierId };
  };

  it("TH5 a tap resolves to the nearest free lattice slot of the band, parametric keys only", () => {
    const slots = slotsOfBand(TREE, band);
    const occupied = occupiedTreeCoords([onSlot(band, 0)]);
    const r = resolveHangTap(TREE, n, band, hitOn(slots[0]), occupied);
    expect(r).not.toBeNull();
    expect(treeSlotKey(r!)).not.toBe(treeSlotKey(slots[0]));
    expect(treeSlotKey(r!)).toBe(treeSlotKey(nearestFreeSlot(TREE, slots[0], occupied, band)!));
    expect(Object.keys(r!).sort()).toEqual(["angleDeg", "heightRatio", "mode", "tierId"]);
    expect(bandOfTier(TREE, r!.tierId)).toBe(band);

    const free = resolveHangTap(TREE, n, band, hitOn(slots[3]), []);
    expect(treeSlotKey(free!)).toBe(treeSlotKey(slots[3]));

    // A band-2 hit for band 3 → band 3's top row.
    const fromBand2 = resolveHangTap(TREE, n, band, hitOn(slotsOfBand(TREE, 2)[0]), []);
    const topTier = tiersOfBand(TREE, band)[0];
    expect(fromBand2!.tierId).toBe(topTier);
    expect(fromBand2!.heightRatio).toBe(TREE.skirtTier.rows[0].heightRatio);

    expect(resolveHangTap(TREE, n, band, hitOn(slots[3], 0.1), [])).toBeNull();
    expect(resolveHangTap(TREE, n, band, hitOn(slots[3]), occupiedTreeCoords(fullBand(band)))).toBeNull();
  });
});
