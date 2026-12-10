// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { GIMMICK_BOUNCE, KRATHONG_MARK_CUE } from "@/config/gimmicks.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { slotsOfBand } from "@/core/world/growingTree";
import { collectOrnamentInstances } from "@/core/world/treeOrnaments";
import { createOrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { PublicCreation } from "@/services/api/creationTypes";
import { loadOrnamentGlbFromDisk } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import {
  applyChristmasOrnaments,
  createChristmasOrnamentBatches,
  resolveOrnamentMarkTarget,
  type ChristmasOrnamentsInput,
} from "./christmasOrnamentBatches";
import { createOrnamentMark } from "./ornamentMark";

const TREE = CHRISTMAS_TREE;

function item(id: string, band: number, slot: number, design: OrnamentDesignId): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId: band,
    appearance: { design },
    coord: { ...slotsOfBand(TREE, band)[slot] },
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}
const fullBand = (b: number) => slotsOfBand(TREE, b).map((_, i) => item(`b${b}-${i}`, b, i, ORNAMENT_DESIGN_IDS[i % 6]));

function applyM(m: ArrayLike<number>, o: number, v: { x: number; y: number; z: number }) {
  return {
    x: m[o] * v.x + m[o + 4] * v.y + m[o + 8] * v.z + m[o + 12],
    y: m[o + 1] * v.x + m[o + 5] * v.y + m[o + 9] * v.z + m[o + 13],
    z: m[o + 2] * v.x + m[o + 6] * v.y + m[o + 10] * v.z + m[o + 14],
  };
}

function setup() {
  const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
  const batches = createChristmasOrnamentBatches(assets);
  const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
  const input: ChristmasOrnamentsInput = { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" };
  applyChristmasOrnaments(batches, assets, input);
  const id = plan.byDesign.ball_01[1].id;
  const other = plan.byDesign.ball_01[2].id;
  const target = resolveOrnamentMarkTarget(assets, input, id)!;
  const otherTarget = resolveOrnamentMarkTarget(assets, input, other)!;
  const mesh = batches.meshes.ball_01;
  const unit = Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16));
  const baseLen = (index: number) => Math.hypot(unit[index * 16], unit[index * 16 + 1], unit[index * 16 + 2]);
  /** The written scale factor of instance `index` relative to the applied (unit) matrix. */
  const factorOf = (index: number) => {
    const a = mesh.instanceMatrix.array;
    const o = index * 16;
    return Math.hypot(a[o], a[o + 1], a[o + 2]) / baseLen(index);
  };
  const matrixOf = (index: number) => Array.from(mesh.instanceMatrix.array.slice(index * 16, index * 16 + 16));
  const unitOf = (index: number) => unit.slice(index * 16, index * 16 + 16);
  const dispose = () => {
    batches.dispose();
    assets.dispose();
  };
  return { assets, batches, plan, input, id, other, target, otherTarget, mesh, factorOf, matrixOf, unitOf, dispose };
}

const F32 = 1e-6;
const S = KRATHONG_MARK_CUE.scale;

describe("ornamentMark (MFW-111)", () => {
  it("OM1 reduced motion: the first tick writes exactly the steady scale and returns false; the next writes nothing", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 0);
    expect(mark.tick(0, false, true)).toBe(false);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    const v = t.mesh.instanceMatrix.version;
    expect(mark.tick(16, false, true)).toBe(false);
    expect(mark.tick(5000, true, true)).toBe(false);
    expect(t.mesh.instanceMatrix.version).toBe(v);
    t.dispose();
  });

  it("OM2 normal motion: the bounce times the steady scale, then exactly the steady scale", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 1000);
    expect(mark.tick(1000, false, false)).toBe(true);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    const quarter = GIMMICK_BOUNCE.periodMs / 4;
    expect(quarter).toBe(70);
    expect(mark.tick(1000 + quarter, false, false)).toBe(true);
    const want = S * (1 + GIMMICK_BOUNCE.amplitude * Math.exp(-quarter / GIMMICK_BOUNCE.decayMs));
    expect(Math.abs(t.factorOf(t.target.index) - want)).toBeLessThan(F32);
    expect(mark.tick(1000 + GIMMICK_BOUNCE.durationMs, false, false)).toBe(false);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    const v = t.mesh.instanceMatrix.version;
    expect(mark.tick(1000 + GIMMICK_BOUNCE.durationMs + 500, false, false)).toBe(false);
    expect(t.mesh.instanceMatrix.version).toBe(v);
    t.dispose();
  });

  it("OM3 while flying the cue is held at its start; the bounce plays from age 0 when the flight ends", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 0);
    for (const now of [0, 300, 900, 2000]) {
      expect(mark.tick(now, true, false)).toBe(true);
      expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    }
    // First non-flying frame at 2016: age 16 from the last held start (2000), not 2016.
    expect(mark.tick(2016, false, false)).toBe(true);
    const age = 16;
    const want = S * (1 + GIMMICK_BOUNCE.amplitude * Math.exp(-age / GIMMICK_BOUNCE.decayMs) * Math.sin((2 * Math.PI * age) / GIMMICK_BOUNCE.periodMs));
    expect(Math.abs(t.factorOf(t.target.index) - want)).toBeLessThan(F32);
    t.dispose();
  });

  it("OM4 another id restarts the cue and unmarks the old one; null restores the unmarked matrix once", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 0);
    mark.tick(GIMMICK_BOUNCE.durationMs, false, false);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    mark.setMarked(t.other, 5000);
    expect(t.matrixOf(t.target.index)).toEqual(t.unitOf(t.target.index));
    expect(mark.tick(5000 + 70, false, false)).toBe(true); // restarted: age 70, mid-bounce
    expect(t.factorOf(t.otherTarget.index)).toBeGreaterThan(S);
    mark.setMarked(null, 6000);
    expect(t.matrixOf(t.otherTarget.index)).toEqual(t.unitOf(t.otherTarget.index));
    const v = t.mesh.instanceMatrix.version;
    expect(mark.tick(6016, false, false)).toBe(false);
    expect(mark.tick(6032, true, false)).toBe(false);
    expect(t.mesh.instanceMatrix.version).toBe(v);
    t.dispose();
  });

  it("OM5 bind after the batches were rewritten re-writes the current factor", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 0);
    mark.tick(0, false, true);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    applyChristmasOrnaments(t.batches, t.assets, t.input); // unit scale again
    expect(t.matrixOf(t.target.index)).toEqual(t.unitOf(t.target.index));
    mark.bind(t.batches, t.assets, t.input);
    mark.tick(16, false, true);
    expect(Math.abs(t.factorOf(t.target.index) - S)).toBeLessThan(F32);
    t.dispose();
  });

  it("OM6 an id not in the plan: tick returns false and does not throw", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked("not-there", 0);
    const v = t.mesh.instanceMatrix.version;
    expect(() => mark.tick(0, false, false)).not.toThrow();
    expect(mark.tick(16, true, false)).toBe(false);
    expect(t.mesh.instanceMatrix.version).toBe(v);
    // Never bound: nothing to write either.
    const unbound = createOrnamentMark();
    unbound.setMarked(t.id, 0);
    expect(unbound.tick(0, false, false)).toBe(false);
    t.dispose();
  });

  it("OM7 the hook stays on the slot at every sampled age", () => {
    const t = setup();
    const mark = createOrnamentMark();
    mark.bind(t.batches, t.assets, t.input);
    mark.setMarked(t.id, 0);
    const p = t.target.placement;
    const slot = { x: p.x, y: t.target.tierBaseY + p.yAboveTierBase, z: p.z };
    for (let age = 0; age <= GIMMICK_BOUNCE.durationMs + 50; age += 35) {
      mark.tick(age, false, false);
      const h = applyM(t.mesh.instanceMatrix.array, t.target.index * 16, t.target.hook);
      expect(Math.abs(h.x - slot.x)).toBeLessThan(1e-5);
      expect(Math.abs(h.y - slot.y)).toBeLessThan(1e-5);
      expect(Math.abs(h.z - slot.z)).toBeLessThan(1e-5);
    }
    t.dispose();
  });
});
