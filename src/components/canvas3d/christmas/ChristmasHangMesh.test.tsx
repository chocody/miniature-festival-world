import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedMesh, MeshLambertMaterial } from "three";
import { CHRISTMAS_HANG_MESH_NAME, HANG_SLOT_USERDATA_KEY } from "@/config/events/christmas.hang.config";
import { ORNAMENT_TIERS } from "@/config/events/christmas.ornaments.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_BODY_MATERIAL } from "@/config/ornamentModels.config";
import type { QualityTier } from "@/config/performance.config";
import { cylindricalSurfaceNormal } from "@/core/coordinates/CylindricalCoord";
import { createHangMotionFrame, type HangMotionFrame } from "@/core/effects/treeHangMotion";
import { bandHeight, slotsOfBand, treeCoordToWorld, treeSlotKey, treeTierGeometry } from "@/core/world/growingTree";
import type { OrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import { useDeviceStore } from "@/store/useDeviceStore";
import { loadOrnamentGlbFromDisk, readOrnamentGlb } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import { ChristmasHangMesh, type ChristmasHangMeshHandle } from "./ChristmasHangMesh";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

const created = vi.hoisted(() => ({
  meshes: [] as InstancedMesh[],
  lamberts: [] as MeshLambertMaterial[],
  assets: [] as OrnamentAssets[],
}));
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class RecordingInstancedMesh extends actual.InstancedMesh {
    constructor(...args: ConstructorParameters<typeof actual.InstancedMesh>) {
      super(...args);
      created.meshes.push(this);
    }
  }
  class RecordingLambert extends actual.MeshLambertMaterial {
    constructor(...args: ConstructorParameters<typeof actual.MeshLambertMaterial>) {
      super(...args);
      created.lamberts.push(this);
    }
  }
  return { ...actual, InstancedMesh: RecordingInstancedMesh, MeshLambertMaterial: RecordingLambert };
});
vi.mock("@/components/models/christmas/ornamentAssets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/models/christmas/ornamentAssets")>();
  return {
    ...actual,
    createOrnamentAssets: (...args: Parameters<typeof actual.createOrnamentAssets>) => {
      const a = actual.createOrnamentAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});

const TREE = CHRISTMAS_TREE;
const DESIGN = "ball_01" as const;
const flush = () => act(async () => {});
const flushLoads = async () => {
  await flush();
  await flush();
};
const mesh = () => created.meshes[created.meshes.length - 1];
const setTier = (qualityTier: QualityTier) => useDeviceStore.setState({ qualityTier });

let loader: ReturnType<typeof vi.fn<OrnamentDesignLoad>>;

beforeEach(() => {
  created.meshes.length = 0;
  created.lamberts.length = 0;
  created.assets.length = 0;
  r3f.invalidate.mockClear();
  loader = vi.fn<OrnamentDesignLoad>(loadOrnamentGlbFromDisk);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH" }, true);
});
afterEach(() => cleanup());

async function mount(bandCount: number) {
  const ref = createRef<ChristmasHangMeshHandle>();
  const view = render(<ChristmasHangMesh design={DESIGN} bandCount={bandCount} handleRef={ref} loadDesign={loader} />);
  await flushLoads();
  return { ref, ...view };
}

/** M·v (column-major, instance 0) for a point v. */
function apply(m: ArrayLike<number>, v: { x: number; y: number; z: number }) {
  return {
    x: m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12],
    y: m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13],
    z: m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14],
  };
}

describe("ChristmasHangMesh (MFW-107)", () => {
  it("HM1 one hidden instance; show(slot) puts the hook on the slot facing out; show(null) hides it", async () => {
    const { ref } = await mount(3);
    expect(created.meshes).toHaveLength(1);
    expect(mesh().name).toBe(CHRISTMAS_HANG_MESH_NAME);
    expect(mesh().count).toBe(0);
    const slot = slotsOfBand(TREE, 3)[4];
    act(() => ref.current!.show(slot));
    expect(mesh().count).toBe(1);
    expect(mesh().userData[HANG_SLOT_USERDATA_KEY]).toBe(treeSlotKey(slot));
    const m = mesh().instanceMatrix.array;
    const hook = readOrnamentGlb(DESIGN, ORNAMENT_TIERS.HIGH.lod).hook!;
    const p = treeCoordToWorld(TREE, slot, 3);
    const got = apply(m, hook);
    expect(Math.abs(got.x - p.x)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(got.y - p.y)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(got.z - p.z)).toBeLessThanOrEqual(1e-6);
    const n = cylindricalSurfaceNormal(slot, treeTierGeometry(TREE, slot.tierId, 3));
    const len = Math.hypot(m[8], m[9], m[10]);
    expect(Math.abs(m[8] / len - n.x)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(m[9] / len - n.y)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(m[10] / len - n.z)).toBeLessThanOrEqual(1e-6);
    act(() => ref.current!.show(null));
    expect(mesh().count).toBe(0);
    expect(mesh().userData[HANG_SLOT_USERDATA_KEY]).toBeUndefined();
  });

  it("HM1b (MFW-161) shown while the design loads: hidden (no fallback sphere); loaded: visible; failed: the fallback shows", async () => {
    let settle: { resolve: () => void; reject: () => void } | null = null;
    loader = vi.fn<OrnamentDesignLoad>(
      (design, lod) =>
        new Promise((resolve, reject) => {
          settle = { resolve: () => void loadOrnamentGlbFromDisk(design, lod).then(resolve), reject: () => reject(new Error("404")) };
        }),
    );
    const { ref } = await mount(3);
    act(() => ref.current!.show(slotsOfBand(TREE, 3)[4]));
    expect(mesh().count).toBe(1);
    expect(mesh().visible).toBe(false);
    settle!.resolve();
    await flushLoads();
    await flushLoads();
    expect(mesh().visible).toBe(true);
    cleanup();

    loader = vi.fn<OrnamentDesignLoad>(() => Promise.reject(new Error("404")));
    const failed = await mount(3);
    act(() => failed.ref.current!.show(slotsOfBand(TREE, 3)[4]));
    await flushLoads();
    expect(mesh().geometry).toBe(created.assets[created.assets.length - 1].fallbackGeometry);
    expect(mesh().visible).toBe(true);
  });

  it("HM2 N 3 → 4 with the same slot moves only Y, by one skirt band", async () => {
    const { ref, rerender } = await mount(3);
    const slot = slotsOfBand(TREE, 3)[10];
    act(() => ref.current!.show(slot));
    const before = Array.from(mesh().instanceMatrix.array.slice(0, 16));
    rerender(<ChristmasHangMesh design={DESIGN} bandCount={4} handleRef={ref} loadDesign={loader} />);
    const after = Array.from(mesh().instanceMatrix.array.slice(0, 16));
    after.forEach((v, i) => {
      if (i === 13) expect(Math.abs(v - before[i] - bandHeight(TREE, 2))).toBeLessThanOrEqual(1e-5);
      else expect(v).toBe(before[i]);
    });
    expect(mesh().count).toBe(1);
  });

  it("HM3 LOW draws with the batches' Lambert type, HIGH with the shared design material; nothing transparent, no shadow", async () => {
    setTier("LOW");
    const low = await mount(3);
    act(() => low.ref.current!.show(slotsOfBand(TREE, 3)[0]));
    const lowMaterial = mesh().material as MeshLambertMaterial;
    expect(lowMaterial).toBe(created.lamberts[created.lamberts.length - 1]);
    expect(lowMaterial.type).toBe("MeshLambertMaterial");
    expect(lowMaterial.vertexColors).toBe(ORNAMENT_DESIGN_BODY_MATERIAL.vertexColors);
    expect(lowMaterial.transparent).toBe(false);
    expect(mesh().castShadow).toBe(false);
    low.unmount();

    setTier("HIGH");
    const high = await mount(3);
    act(() => high.ref.current!.show(slotsOfBand(TREE, 3)[0]));
    const assets = created.assets[created.assets.length - 1];
    expect(mesh().material).toBe(assets.designMaterial);
    expect(assets.designMaterial.transparent).toBe(false);
    expect(mesh().castShadow).toBe(false);
  });

  it("HM4 unmount disposes the mesh and the Lambert once each; reduced motion renders identical markup", async () => {
    const { ref, unmount, container } = await mount(3);
    act(() => ref.current!.show(slotsOfBand(TREE, 3)[0]));
    const markup = container.innerHTML;
    let meshDisposed = 0;
    let lambertDisposed = 0;
    mesh().addEventListener("dispose", () => (meshDisposed += 1));
    created.lamberts[created.lamberts.length - 1].addEventListener("dispose", () => (lambertDisposed += 1));
    unmount();
    expect([meshDisposed, lambertDisposed]).toEqual([1, 1]);

    useDeviceStore.setState({ reducedMotion: true });
    const reduced = await mount(3);
    act(() => reduced.ref.current!.show(slotsOfBand(TREE, 3)[0]));
    expect(reduced.container.innerHTML).toBe(markup);
  });

  it("HM5 a slot on a band the bandCount tree does not draw yet hides the mesh instead of throwing", async () => {
    const { ref } = await mount(3);
    act(() => ref.current!.show(slotsOfBand(TREE, 3)[0]));
    expect(mesh().count).toBe(1);
    expect(() => act(() => ref.current!.show(slotsOfBand(TREE, 4)[0]))).not.toThrow();
    expect(mesh().count).toBe(0);
    expect(mesh().userData[HANG_SLOT_USERDATA_KEY]).toBeUndefined();
  });
});

describe("ChristmasHangMesh motion (MFW-108)", () => {
  const frame = (patch: Partial<HangMotionFrame> = {}): HangMotionFrame => ({ ...createHangMotionFrame(), ...patch });
  const hookOf = () => readOrnamentGlb(DESIGN, ORNAMENT_TIERS.HIGH.lod).hook!;
  const matrix = () => Array.from(mesh().instanceMatrix.array.slice(0, 16));

  it("HM6 a zero frame = the show matrix; out d → hook at P + n·d; setMotion(null) → the rest matrix", async () => {
    const { ref } = await mount(3);
    const slot = slotsOfBand(TREE, 3)[4];
    act(() => ref.current!.show(slot));
    const rest = matrix();
    act(() => ref.current!.setMotion(frame({ animating: true })));
    expect(matrix()).toEqual(rest);
    const d = 0.6;
    act(() => ref.current!.setMotion(frame({ out: d, animating: true })));
    const p = treeCoordToWorld(TREE, slot, 3);
    const n = cylindricalSurfaceNormal(slot, treeTierGeometry(TREE, slot.tierId, 3));
    const got = apply(mesh().instanceMatrix.array, hookOf());
    expect(Math.abs(got.x - (p.x + n.x * d))).toBeLessThanOrEqual(1e-5);
    expect(Math.abs(got.y - (p.y + n.y * d))).toBeLessThanOrEqual(1e-5);
    expect(Math.abs(got.z - (p.z + n.z * d))).toBeLessThanOrEqual(1e-5);
    act(() => ref.current!.setMotion(null));
    expect(matrix()).toEqual(rest);
  });

  it("HM7 slotPointInto writes the shown slot's hook point; hidden → false, out untouched", async () => {
    const { ref } = await mount(3);
    const out = { x: 7, y: 7, z: 7 };
    expect(ref.current!.slotPointInto(out)).toBe(false);
    expect(out).toEqual({ x: 7, y: 7, z: 7 });
    const slot = slotsOfBand(TREE, 3)[2];
    act(() => ref.current!.show(slot));
    expect(ref.current!.slotPointInto(out)).toBe(true);
    const p = treeCoordToWorld(TREE, slot, 3);
    expect(Math.abs(out.x - p.x)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(out.y - p.y)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(out.z - p.z)).toBeLessThanOrEqual(1e-9);
    act(() => ref.current!.show(null));
    const kept = { ...out };
    expect(ref.current!.slotPointInto(out)).toBe(false);
    expect(out).toEqual(kept);
  });

  it("HM8 show(slot) again during a flight frame keeps the offset (no pop)", async () => {
    const { ref } = await mount(3);
    const slot = slotsOfBand(TREE, 3)[4];
    act(() => ref.current!.show(slot));
    const flight = frame({ out: 1.5, up: -0.75, animating: true });
    act(() => ref.current!.setMotion(flight));
    const posed = matrix();
    act(() => ref.current!.show({ ...slot }));
    expect(matrix()).toEqual(posed);
    act(() => ref.current!.setMotion(null));
    expect(matrix()).not.toEqual(posed);
  });
});
