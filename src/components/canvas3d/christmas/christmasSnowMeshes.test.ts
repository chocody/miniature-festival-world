// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Matrix4, Raycaster, type Intersection } from "three";
import { CHRISTMAS_SNOWFALL, CHRISTMAS_SNOWFALL_LOOK, CHRISTMAS_SNOWFALL_NAME } from "@/config/events/christmas.snow.config";
import { createMoteFrameOut } from "@/core/world/moteFan";
import { prepareSnowFlakeAnchors, snowFlakeFrameInto } from "@/core/world/snowfall";
import { createMoteMaterial } from "../ambientMeshes";
import { countTriangles } from "../geometry";
import {
  applyChristmasSnowLook,
  createChristmasSnowAssets,
  createChristmasSnowGeometry,
  createSnowWriteScratch,
  writeSnowInstances,
} from "./christmasSnowMeshes";

const flags = (m: ReturnType<typeof createMoteMaterial>) => [m.transparent, m.depthWrite, m.vertexColors, m.blending, m.toneMapped, m.side, m.polygonOffset];

describe("christmas snow meshes (MFW-123)", () => {
  it("SM1 the snow material is the mote material kind", () => {
    const snow = createChristmasSnowAssets(4, "DAY")!;
    const mote = createMoteMaterial("DAY");
    expect(snow.material.constructor).toBe(mote.constructor);
    expect(flags(snow.material)).toEqual(flags(mote));
  });

  it("SM2 assets", () => {
    expect(createChristmasSnowAssets(0, "DAY")).toBeNull();
    for (const bad of [-1, 1.5]) expect(() => createChristmasSnowAssets(bad, "DAY")).toThrow(RangeError);
    const { mesh } = createChristmasSnowAssets(48, "DAY")!;
    expect([mesh.count, mesh.name, mesh.frustumCulled, mesh.castShadow, mesh.receiveShadow]).toEqual([48, CHRISTMAS_SNOWFALL_NAME, false, false, false]);
    const hits: Intersection[] = [];
    mesh.raycast(new Raycaster(), hits);
    expect(hits).toHaveLength(0);
  });

  it("SM3 24 triangles per flake", () => {
    expect(countTriangles(createChristmasSnowGeometry())).toBe(24);
  });

  it("SM4 the writer matches the frame function", () => {
    const { mesh } = createChristmasSnowAssets(8, "DAY")!;
    const anchors = prepareSnowFlakeAnchors(8, CHRISTMAS_SNOWFALL);
    const before = mesh.instanceMatrix.version;
    writeSnowInstances(mesh, anchors, 5000, true, 0, CHRISTMAS_SNOWFALL, createSnowWriteScratch());
    expect(mesh.instanceMatrix.version).toBeGreaterThan(before);
    for (const i of [0, 7]) {
      const f = snowFlakeFrameInto(anchors[i], 5000, true, 0, CHRISTMAS_SNOWFALL, createMoteFrameOut());
      const expected = new Matrix4().makeScale(f.radius, f.radius, f.radius).setPosition(f.x, f.y, f.z);
      const got = new Matrix4();
      mesh.getMatrixAt(i, got);
      got.elements.forEach((v, k) => expect(v).toBeCloseTo(expected.elements[k], 5)); // Float32 instance storage
    }
  });

  it("SM5 dispose frees geometry, material and mesh once each", () => {
    const a = createChristmasSnowAssets(4, "DAY")!;
    const spies = [vi.spyOn(a.geometry, "dispose"), vi.spyOn(a.material, "dispose"), vi.spyOn(a.mesh, "dispose")];
    a.dispose();
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
  });

  it("SM6 recolour keeps the same material", () => {
    const a = createChristmasSnowAssets(4, "DAY")!;
    const m = a.material;
    applyChristmasSnowLook(m, "NIGHT");
    expect(a.material).toBe(m);
    expect(m.color.getHexString().toUpperCase()).toBe(CHRISTMAS_SNOWFALL_LOOK.NIGHT.color.slice(1));
    expect(m.opacity).toBe(CHRISTMAS_SNOWFALL_LOOK.NIGHT.opacity);
  });
});
