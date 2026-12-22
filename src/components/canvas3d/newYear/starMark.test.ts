// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_TWINKLE } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { GIMMICK_BOUNCE, KRATHONG_MARK_CUE } from "@/config/gimmicks.config";
import { createBounceFrame, writeMarkCueAt } from "@/core/effects/gimmickCurves";
import { skySlots } from "@/core/world/constellationSky";
import { collectSkyStars, skyStarSize, type SkyStarPlan } from "@/core/world/skyStars";
import { createStarAssets } from "@/components/models/newYear/starAssets";
import type { PublicCreation } from "@/services/api/creationTypes";
import { loadStarGlbFromDisk } from "../../../../tests/unit/fixtures/starGlbLoader";
import { applyNewYearStars, createNewYearStarBatches, writeNewYearStarTwinkle, type NewYearStarBatches } from "./newYearStarBatches";
import { createStarMark, resolveStarMarkTarget, writeStarInstanceScale } from "./starMark";

/* MFW-144: the Find My mark on one star instance. */

const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);

function star(id: string, zone: number, slot: number, design: StarDesignId): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design },
    coord: { ...SLOTS[slot] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const fullZone = (z: number, order: readonly number[] = SLOTS.map((_, i) => i)) =>
  order.map((i) => star(`z${z}-${i}`, z, i, STAR_DESIGN_IDS[i % 3]));

function build(items: readonly PublicCreation[]): { b: NewYearStarBatches; plan: SkyStarPlan } {
  const assets = createStarAssets({ loadDesign: loadStarGlbFromDisk });
  const b = createNewYearStarBatches(assets);
  const plan = collectSkyStars(SKY, [2], { 2: items });
  applyNewYearStars(b, assets, { sky: SKY, zoneCount: 6, plan, lod: "medium" });
  return { b, plan };
}
const ID = "z2-32";
/** The own size of the marked star (MFW-178), and its steady marked size. */
const REST = Math.fround(0.140625 * skyStarSize(SKY, 2, SLOTS[32]));
const MARKED = Math.fround(REST * KRATHONG_MARK_CUE.scale);
const diag = (b: NewYearStarBatches, d: StarDesignId, i: number) => {
  const a = b.meshes[d].instanceMatrix.array as Float32Array;
  return [a[i * 16], a[i * 16 + 5], a[i * 16 + 10]];
};

describe("starMark (MFW-144)", () => {
  it("SM1 resolve returns the design and index whose creationIds entry is the id; an unknown id gives null", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    expect(t.id).toBe(ID);
    expect(b.creationIds[t.design][t.index]).toBe(ID);
    expect(resolveStarMarkTarget(plan, "nope")).toBeNull();
  });

  it("SM2 reduced motion: the tick writes the steady diagonal only, returns false, and leaves the rest alone", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    const mesh = b.meshes[t.design];
    const before = Float32Array.from(mesh.instanceMatrix.array as Float32Array);
    const mark = createStarMark();
    mark.bind(b, plan);
    mark.setMarked(ID, 0);
    expect(mark.tick(0, false, true)).toBe(false);
    expect(diag(b, t.design, t.index)).toEqual([MARKED, MARKED, MARKED]);
    const after = mesh.instanceMatrix.array as Float32Array;
    for (let k = 0; k < after.length; k++) {
      const inTarget = k >= t.index * 16 && k < t.index * 16 + 16;
      const isDiag = inTarget && [0, 5, 10].includes(k - t.index * 16);
      if (!isDiag) expect(after[k], `float ${k}`).toBe(before[k]);
    }
    expect(MARKED).toBe(Math.fround(REST * 1.2));
  });

  it("SM3 flying holds the steady size and returns true; after it the bounce plays, then the steady size and false", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    const mark = createStarMark();
    mark.bind(b, plan);
    mark.setMarked(ID, 100);
    expect(mark.tick(100, true, false)).toBe(true);
    expect(diag(b, t.design, t.index)[0]).toBe(MARKED);
    expect(mark.tick(900, true, false)).toBe(true);
    const frame = createBounceFrame();
    let sawBounce = false;
    for (let age = 10; age < GIMMICK_BOUNCE.durationMs * 3; age += 10) {
      const wantsFrames = mark.tick(900 + age, false, false);
      writeMarkCueAt(age, false, frame);
      expect(diag(b, t.design, t.index)[0], `age ${age}`).toBe(Math.fround(REST * frame.scale));
      expect(wantsFrames, `age ${age}`).toBe(!frame.done);
      if (frame.scale !== KRATHONG_MARK_CUE.scale) sawBounce = true;
    }
    expect(sawBounce).toBe(true);
    expect(mark.tick(900 + GIMMICK_BOUNCE.durationMs * 4, false, false)).toBe(false);
    expect(diag(b, t.design, t.index)[0]).toBe(MARKED);
  });

  it("SM4 after the twinkle the next tick restores the mark and bumps the version; an idle tick does not", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    const mesh = b.meshes[t.design];
    const mark = createStarMark();
    mark.bind(b, plan);
    mark.setMarked(ID, 0);
    mark.tick(0, false, true);
    writeNewYearStarTwinkle(b, 1150, STAR_TWINKLE);
    const v = mesh.instanceMatrix.version;
    mark.tick(1160, false, true);
    expect(diag(b, t.design, t.index)).toEqual([MARKED, MARKED, MARKED]);
    expect(mesh.instanceMatrix.version).toBe(v + 1);
    mark.tick(1170, false, true);
    expect(mesh.instanceMatrix.version).toBe(v + 1);
  });

  it("SM5 setMarked(null) writes the rest size to the old instance once", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    const mesh = b.meshes[t.design];
    const mark = createStarMark();
    mark.bind(b, plan);
    mark.setMarked(ID, 0);
    mark.tick(0, false, true);
    mark.setMarked(null, 5);
    expect(diag(b, t.design, t.index)).toEqual([REST, REST, REST]);
    const v = mesh.instanceMatrix.version;
    expect(mark.tick(10, false, false)).toBe(false);
    expect(mesh.instanceMatrix.version).toBe(v);
  });

  it("SM6 an id that is not drawn writes nothing and the tick returns false", () => {
    const { b, plan } = build(fullZone(2));
    const versions = STAR_DESIGN_IDS.map((d) => b.meshes[d].instanceMatrix.version);
    const mark = createStarMark();
    mark.bind(b, plan);
    mark.setMarked("not-drawn", 0);
    expect(mark.tick(0, false, false)).toBe(false);
    expect(mark.tick(0, true, false)).toBe(false);
    expect(mark.tick(0, false, true)).toBe(false);
    expect(STAR_DESIGN_IDS.map((d) => b.meshes[d].instanceMatrix.version)).toEqual(versions);
  });

  it("SM7 bind to a plan where the star moved index marks the new index", () => {
    const first = build(fullZone(2));
    const mark = createStarMark();
    mark.bind(first.b, first.plan);
    mark.setMarked(ID, 0);
    const t0 = resolveStarMarkTarget(first.plan, ID)!;
    mark.tick(0, false, true);
    const reversed = build(fullZone(2, SLOTS.map((_, i) => i).slice(3)));
    const t1 = resolveStarMarkTarget(reversed.plan, ID)!;
    expect(t1.index).not.toBe(t0.index);
    mark.bind(reversed.b, reversed.plan);
    mark.tick(10, false, true);
    expect(diag(reversed.b, t1.design, t1.index)).toEqual([MARKED, MARKED, MARKED]);
  });

  it("writeStarInstanceScale refuses a wrong id or an out-of-range index", () => {
    const { b, plan } = build(fullZone(2));
    const t = resolveStarMarkTarget(plan, ID)!;
    expect(writeStarInstanceScale(b, { ...t, id: "other" }, 1.2)).toBe(false);
    expect(writeStarInstanceScale(b, { ...t, index: -1 }, 1.2)).toBe(false);
    expect(writeStarInstanceScale(b, { ...t, index: 9999 }, 1.2)).toBe(false);
    expect(writeStarInstanceScale(b, t, 1.2)).toBe(true);
    expect(writeStarInstanceScale(b, t, 1.2)).toBe(false);
  });
});
