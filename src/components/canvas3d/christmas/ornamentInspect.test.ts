// @vitest-environment node
import { InstancedMesh, Matrix4, SphereGeometry, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { DRAG_START_DISTANCE_PX } from "@/config/interaction.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { ChristmasOrnamentBatches } from "./christmasOrnamentBatches";
import {
  createOrnamentClickHandlers,
  locateOrnamentInstance,
  resolveOrnamentTap,
  writeOrnamentPoint,
  type OrnamentClickEvent,
} from "./ornamentInspect";

/** Instance matrices: instance i at (i, 2i, 3i) with its +Z axis along `normals[i]`. */
function matrices(normals: readonly [number, number, number][]): Float32Array {
  const out = new Float32Array(normals.length * 16);
  normals.forEach((n, i) => {
    const z = new Vector3(...n).normalize();
    const up = Math.abs(z.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const x = new Vector3().crossVectors(up, z).normalize();
    const y = new Vector3().crossVectors(z, x);
    new Matrix4().makeBasis(x, y, z).setPosition(i, 2 * i, 3 * i).toArray(out, i * 16);
  });
  return out;
}

const FRONT: [number, number, number] = [0, 0, 1];
const TOWARD_CAMERA = { x: 0, y: 0, z: -1 };

function fakeBatches(): Pick<ChristmasOrnamentBatches, "meshes" | "creationIds"> {
  const geometry = new SphereGeometry(1);
  const material = new MeshBasicMaterial();
  const meshes = {} as Record<OrnamentDesignId, InstancedMesh>;
  const creationIds = {} as Record<OrnamentDesignId, string[]>;
  for (const d of ORNAMENT_DESIGN_IDS) {
    meshes[d] = new InstancedMesh(geometry, material, 4);
    creationIds[d] = [];
  }
  const m = matrices([FRONT, FRONT, FRONT, FRONT]);
  meshes.star_01.instanceMatrix.array.set(m);
  creationIds.star_01.push("s0", "s1", "s2");
  meshes.bell_01.instanceMatrix.array.set(m);
  creationIds.bell_01.push("a", "b");
  return { meshes, creationIds };
}

function click(partial: Partial<OrnamentClickEvent>): OrnamentClickEvent & { stopPropagation: ReturnType<typeof vi.fn> } {
  return { ray: { direction: TOWARD_CAMERA }, stopPropagation: vi.fn(), ...partial } as OrnamentClickEvent & {
    stopPropagation: ReturnType<typeof vi.fn>;
  };
}

describe("ornamentInspect (MFW-112)", () => {
  it("OI1 resolves the instance's creation id when it faces the ray", () => {
    const m = matrices([FRONT, FRONT]);
    expect(resolveOrnamentTap(["a", "b"], m, 1, TOWARD_CAMERA)).toBe("b");
    expect(resolveOrnamentTap(["a", "b"], m, 0, TOWARD_CAMERA)).toBe("a");
  });

  it.each([undefined, -1, 1.5, 2, Number.NaN, "1", null])("OI2 instanceId %s → null", (instanceId) => {
    expect(resolveOrnamentTap(["a", "b"], matrices([FRONT, FRONT]), instanceId, TOWARD_CAMERA)).toBeNull();
  });

  it("OI3 a back-facing or perpendicular ornament → null", () => {
    const m = matrices([FRONT, FRONT]);
    expect(resolveOrnamentTap(["a", "b"], m, 1, { x: 0, y: 0, z: 1 })).toBeNull();
    expect(resolveOrnamentTap(["a", "b"], m, 1, { x: 1, y: 0, z: 0 })).toBeNull();
    expect(resolveOrnamentTap(["a", "b"], m, 1, { x: 0, y: 1, z: 0 })).toBeNull();
  });

  it("OI4 a tap stops propagation and reports once; a drag or a back-facing hit does neither", () => {
    const onTapped = vi.fn();
    const handlers = createOrnamentClickHandlers(fakeBatches(), onTapped);
    for (const delta of [0, undefined]) {
      onTapped.mockClear();
      const e = click({ delta, instanceId: 1 });
      handlers.bell_01(e);
      expect(e.stopPropagation).toHaveBeenCalledTimes(1);
      expect(onTapped).toHaveBeenCalledTimes(1);
      expect(onTapped).toHaveBeenCalledWith("b");
    }
    onTapped.mockClear();
    const drag = click({ delta: DRAG_START_DISTANCE_PX + 1, instanceId: 1 });
    handlers.bell_01(drag);
    const back = click({ delta: 0, instanceId: 1, ray: { direction: { x: 0, y: 0, z: 1 } } });
    handlers.bell_01(back);
    const outOfRange = click({ delta: 0, instanceId: 2 });
    handlers.bell_01(outOfRange);
    for (const e of [drag, back, outOfRange]) expect(e.stopPropagation).not.toHaveBeenCalled();
    expect(onTapped).not.toHaveBeenCalled();
  });

  it("OI5 locateOrnamentInstance finds design and index; an unknown id → null", () => {
    const b = fakeBatches();
    expect(locateOrnamentInstance(b.creationIds, "s2")).toEqual({ design: "star_01", index: 2 });
    expect(locateOrnamentInstance(b.creationIds, "b")).toEqual({ design: "bell_01", index: 1 });
    expect(locateOrnamentInstance(b.creationIds, "nope")).toBeNull();
  });

  it("OI6 exactly the six design handlers; ids are read at click time", () => {
    const b = fakeBatches();
    const onTapped = vi.fn();
    const handlers = createOrnamentClickHandlers(b, onTapped);
    expect(Object.keys(handlers).sort()).toEqual([...ORNAMENT_DESIGN_IDS].sort());
    b.creationIds.star_01[0] = "changed";
    handlers.star_01(click({ delta: 0, instanceId: 0 }));
    expect(onTapped).toHaveBeenCalledWith("changed");
  });

  it("OI7 writeOrnamentPoint writes the instance translation into out and returns it", () => {
    const m = matrices([FRONT, FRONT, FRONT]);
    const out = { x: 0, y: 0, z: 0 };
    expect(writeOrnamentPoint(m, 2, out)).toBe(out);
    expect(out).toEqual({ x: 2, y: 4, z: 6 });
  });
});
