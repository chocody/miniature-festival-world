import { cleanup, render } from "@testing-library/react";
import { createRef, StrictMode, type RefObject } from "react";
import { Matrix4, Vector3, type InstancedMesh } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SCULPTURE_SIGN, NEW_YEAR_SKY_BACKDROP, sculptureSignPoint } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_ENVIRONMENT_TIERS } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { skyBackdropLayout } from "@/core/world/skyBackdrop";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NewYearEnvironment } from "./NewYearEnvironment";
import type { NewYearEnvironmentAssets } from "./newYearEnvironmentMeshes";
import { NEW_YEAR_PLAZA_TURN_GROUP_NAME, NEW_YEAR_SCENE_OBJECT_NAMES, NEW_YEAR_SKY_RISE_GROUP_NAME } from "./newYearSceneNames";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

const created = vi.hoisted(() => ({ assets: [] as NewYearEnvironmentAssets[] }));
vi.mock("./newYearEnvironmentMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearEnvironmentMeshes")>();
  return {
    ...actual,
    createNewYearEnvironmentAssets: (...args: Parameters<typeof actual.createNewYearEnvironmentAssets>) => {
      const a = actual.createNewYearEnvironmentAssets(...args);
      // The jsdom markup writes `<primitive object>` as String(object): name each mesh so a test can find its primitive.
      for (const o of [a.ground, a.plinth, a.sculpture, a.skyGradient, a.backgroundStars, a.lampPools]) o.toString = () => o.name;
      created.assets.push(a);
      return a;
    },
  };
});

const layoutOf = (n: number) => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, n, ZONE_STREAM_LOAD_RADIUS);
/** Rows of background stars with the newest zone in focus; MFW-172: one more above zone 1 when the window reaches it. */
const rowsIn = (n: number) => (n <= ZONE_STREAM_LOAD_RADIUS + 1 ? n + 1 : ZONE_STREAM_LOAD_RADIUS + 1);

beforeEach(() => {
  created.assets.length = 0;
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});
afterEach(() => cleanup());

/** Counts dispose events of every geometry, material and InstancedMesh of an asset set. */
function watchDispose(a: NewYearEnvironmentAssets) {
  const counts = { geometries: [0, 0, 0, 0, 0, 0], materials: [0, 0, 0, 0, 0, 0], sculpture: 0, stars: 0, pools: 0 };
  a.geometries.forEach((g, i) => g.addEventListener("dispose", () => (counts.geometries[i] += 1)));
  a.materials.forEach((m, i) => m.addEventListener("dispose", () => (counts.materials[i] += 1)));
  a.sculpture.addEventListener("dispose", () => (counts.sculpture += 1));
  a.backgroundStars.addEventListener("dispose", () => (counts.stars += 1));
  a.lampPools.addEventListener("dispose", () => (counts.pools += 1));
  return counts;
}
const ONCE = { geometries: [1, 1, 1, 1, 1, 1], materials: [1, 1, 1, 1, 1, 1], sculpture: 1, stars: 1, pools: 1 };

describe("NewYearEnvironment (MFW-135)", () => {
  it("NE1 unmount disposes the 6 geometries, the 6 materials and the 3 InstancedMeshes once each", () => {
    const { unmount } = render(<NewYearEnvironment tier="HIGH" shadows layout={layoutOf(6)} />);
    expect(created.assets).toHaveLength(1);
    const a = created.assets[0];
    expect(a.geometries).toHaveLength(6);
    expect(a.materials).toHaveLength(6);
    const counts = watchDispose(a);
    unmount();
    expect(counts).toEqual(ONCE);
  });

  it("NE2 a layout change rewrites the stars in the same set; a tier change disposes the old set and builds a new one", () => {
    const { rerender } = render(<NewYearEnvironment tier="HIGH" shadows layout={layoutOf(1)} />);
    const high = created.assets[0];
    expect(high.backgroundStars.count).toBe(rowsIn(1) * NEW_YEAR_ENVIRONMENT_TIERS.HIGH.backgroundStarsPerZone);
    const counts = watchDispose(high);
    r3f.invalidate.mockClear();
    rerender(<NewYearEnvironment tier="HIGH" shadows layout={layoutOf(6)} />);
    expect(created.assets).toHaveLength(1);
    expect(high.backgroundStars.count).toBe(rowsIn(6) * NEW_YEAR_ENVIRONMENT_TIERS.HIGH.backgroundStarsPerZone);
    expect(r3f.invalidate).toHaveBeenCalled();
    expect(counts.stars).toBe(0);
    rerender(<NewYearEnvironment tier="LOW" shadows layout={layoutOf(6)} />);
    expect(created.assets).toHaveLength(2);
    expect(counts).toEqual(ONCE);
    const low = created.assets[1];
    expect(low.backgroundStars.count).toBe(rowsIn(6) * NEW_YEAR_ENVIRONMENT_TIERS.LOW.backgroundStarsPerZone);
  });

  it("NE3 StrictMode: the real unmount still disposes the kept set (no latch after the simulated unmount)", () => {
    const layout = layoutOf(6);
    const { unmount } = render(
      <StrictMode>
        <NewYearEnvironment tier="HIGH" shadows layout={layout} />
      </StrictMode>,
    );
    // The kept set is the one the backdrop was applied to (StrictMode may build and drop a second memo result).
    const kept = created.assets.filter((x) => x.backgroundStars.count > 0);
    expect(kept.length).toBeGreaterThanOrEqual(1);
    const counts = kept.map(watchDispose);
    unmount();
    for (const c of counts) for (const n of [...c.geometries, ...c.materials, c.sculpture, c.stars, c.pools]) expect(n).toBeGreaterThanOrEqual(1);
  });

  it("NE4 the markup is identical under reduced motion; no frame callback exists", () => {
    const layout = layoutOf(6);
    const plain = render(<NewYearEnvironment tier="HIGH" shadows layout={layout} />).container.innerHTML;
    cleanup();
    useDeviceStore.setState({ reducedMotion: true });
    const reduced = render(<NewYearEnvironment tier="HIGH" shadows layout={layout} />).container.innerHTML;
    expect(reduced).toBe(plain);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  it("NE5 the 6 named primitives render; shadows follow the prop", () => {
    const layout = layoutOf(6);
    const { container, rerender } = render(<NewYearEnvironment tier="HIGH" shadows={false} layout={layout} />);
    for (const name of Object.values(NEW_YEAR_SCENE_OBJECT_NAMES)) {
      expect(container.querySelectorAll(`primitive[object="${name}"]`), name).toHaveLength(1);
    }
    expect(container.querySelectorAll("primitive")).toHaveLength(6);
    const a = created.assets[0];
    const flags = () => [a.plinth.castShadow, a.sculpture.castShadow, a.ground.receiveShadow];
    expect(flags()).toEqual([false, false, false]);
    rerender(<NewYearEnvironment tier="HIGH" shadows layout={layout} />);
    expect(flags()).toEqual([true, true, true]);
    expect([a.ground.castShadow, a.lampPools.castShadow, a.skyGradient.castShadow, a.backgroundStars.castShadow]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    rerender(<NewYearEnvironment tier="HIGH" shadows={false} layout={layout} />);
    expect(flags()).toEqual([false, false, false]);
    expect(created.assets).toHaveLength(1);
  });

  it("NE-S1 the clay 2027 stands as a village sign (MFW-165): every bar and the plinth are the plaza layout moved by sculptureSignPoint", () => {
    render(<NewYearEnvironment tier="HIGH" shadows={false} layout={layoutOf(1)} />);
    const s = created.assets[0].sculpture;
    s.updateMatrixWorld(true);
    const local = new Matrix4();
    const world = new Vector3();
    for (let i = 0; i < s.count; i++) {
      s.getMatrixAt(i, local);
      const p = new Vector3().setFromMatrixPosition(local);
      world.copy(p).applyMatrix4(s.matrixWorld);
      const want = sculptureSignPoint({ x: p.x, y: p.y, z: p.z });
      expect(world.x).toBeCloseTo(want.x, 6);
      expect(world.y).toBeCloseTo(want.y, 6);
      expect(world.z).toBeCloseTo(want.z, 6);
    }
    const k = NEW_YEAR_SCULPTURE_SIGN.scale;
    expect(s.scale.toArray()).toEqual([k, k, k]);
    const plinth = created.assets[0].plinth;
    expect(plinth.scale.toArray()).toEqual([k, k, k]);
    plinth.geometry.computeBoundingBox();
    plinth.updateMatrixWorld(true);
    const box = plinth.geometry.boundingBox!.clone().applyMatrix4(plinth.matrixWorld);
    expect(box.min.y).toBeCloseTo(NEW_YEAR_PLAZA.groundY, 6);
  });

  it("NE-R1 sculptureRef points to the clay 2027 after mount, to the new mesh after a tier change, and is null after unmount (MFW-149)", () => {
    const sculptureRef = createRef<InstancedMesh | null>() as RefObject<InstancedMesh | null>;
    const layout = layoutOf(6);
    const { rerender, unmount } = render(<NewYearEnvironment tier="HIGH" shadows layout={layout} sculptureRef={sculptureRef} />);
    expect(sculptureRef.current).toBe(created.assets[0].sculpture);
    rerender(<NewYearEnvironment tier="LOW" shadows layout={layout} sculptureRef={sculptureRef} />);
    expect(created.assets).toHaveLength(2);
    expect(sculptureRef.current).toBe(created.assets[1].sculpture);
    unmount();
    expect(sculptureRef.current).toBeNull();
  });

  it("NE-R2 (MFW-172) lampPoolsRef follows the light pools like sculptureRef", () => {
    const lampPoolsRef = createRef<InstancedMesh | null>() as RefObject<InstancedMesh | null>;
    const layout = layoutOf(6);
    const { rerender, unmount } = render(<NewYearEnvironment tier="HIGH" shadows layout={layout} lampPoolsRef={lampPoolsRef} />);
    expect(lampPoolsRef.current).toBe(created.assets[0].lampPools);
    rerender(<NewYearEnvironment tier="LOW" shadows layout={layout} lampPoolsRef={lampPoolsRef} />);
    expect(lampPoolsRef.current).toBe(created.assets[1].lampPools);
    unmount();
    expect(lampPoolsRef.current).toBeNull();
  });

  it("NE-G1 (MFW-143) the rise group holds the background stars and the children; the gradient and the plaza stay outside", () => {
    const { container } = render(
      <NewYearEnvironment tier="HIGH" shadows layout={layoutOf(6)} riseGroupRef={createRef()}>
        <mesh name="ne-g1-child" />
      </NewYearEnvironment>,
    );
    const group = container.querySelector(`group[name="${NEW_YEAR_SKY_RISE_GROUP_NAME}"]`)!;
    expect(group).not.toBeNull();
    expect(group.querySelectorAll(`primitive[object="${NEW_YEAR_SCENE_OBJECT_NAMES.backgroundStars}"]`)).toHaveLength(1);
    expect(group.querySelectorAll('mesh[name="ne-g1-child"]')).toHaveLength(1);
    for (const key of ["skyGradient", "ground", "plinth", "sculpture", "lampPools"] as const) {
      expect(group.querySelectorAll(`primitive[object="${NEW_YEAR_SCENE_OBJECT_NAMES[key]}"]`), key).toHaveLength(0);
      expect(container.querySelectorAll(`primitive[object="${NEW_YEAR_SCENE_OBJECT_NAMES[key]}"]`), key).toHaveLength(1);
    }
  });

  it("NE-T1 (MFW-167) the turn group holds the sign, its plinth, the light pools (MFW-172) and the plaza children; the ground, sky and rise group stay outside", () => {
    const { container } = render(
      <NewYearEnvironment
        tier="HIGH"
        shadows
        layout={layoutOf(6)}
        riseGroupRef={createRef()}
        turnGroupRef={createRef()}
        plaza={<mesh name="ne-t1-plaza" />}
      >
        <mesh name="ne-t1-star" />
      </NewYearEnvironment>,
    );
    const turn = container.querySelector(`group[name="${NEW_YEAR_PLAZA_TURN_GROUP_NAME}"]`)!;
    expect(turn).not.toBeNull();
    for (const key of ["plinth", "sculpture", "lampPools"] as const) {
      expect(turn.querySelectorAll(`primitive[object="${NEW_YEAR_SCENE_OBJECT_NAMES[key]}"]`), key).toHaveLength(1);
    }
    expect(turn.querySelectorAll('mesh[name="ne-t1-plaza"]')).toHaveLength(1);
    for (const key of ["skyGradient", "ground", "backgroundStars"] as const) {
      expect(turn.querySelectorAll(`primitive[object="${NEW_YEAR_SCENE_OBJECT_NAMES[key]}"]`), key).toHaveLength(0);
    }
    expect(turn.querySelectorAll(`group[name="${NEW_YEAR_SKY_RISE_GROUP_NAME}"]`)).toHaveLength(0);
    expect(turn.querySelectorAll('mesh[name="ne-t1-star"]')).toHaveLength(0);
  });
});
