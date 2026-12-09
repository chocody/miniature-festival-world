import { createRef, type RefObject } from "react";
import { cleanup, render } from "@testing-library/react";
import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { BLOB_SHADOW_TIER_GEOMETRY } from "@/config/look.config";
import type { EffectPoolCaps } from "@/config/performance.config";
import { VILLAGE_FOLIAGE_PARTS, VILLAGE_HOUSE_WINDOW_PART, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import { createObjectPoolManager, fireworkDurationMs, type ObjectPoolManager } from "@/core/effects";
import { useDeviceStore } from "@/store/useDeviceStore";
import { CHRISTMAS_VILLAGE_LAYOUT } from "@/components/models/christmas/christmasVillageLayout";
import {
  CHRISTMAS_HOUSE_SMOKE_ORIGINS,
  CHRISTMAS_PINE_LEAF_ANCHORS,
  CHRISTMAS_WINDOWS_PER_HOUSE,
} from "@/components/models/christmas/christmasVillageTaps";
import { SCENE_OBJECT_NAMES } from "../sceneObjectNames";
import { SceneEffects, type SceneEffectsHandle, type SceneEffectsTick } from "./SceneEffects";

/*
 * MFW-114: SceneEffects without a river frame (the Christmas plaza data) and driven by an external tick. The r3f mock is the one of
 * SceneEffects.test.tsx (useFrame records its callback; useThree hands out invalidate).
 */

const r3f = vi.hoisted(() => ({
  frame: null as null | (() => void),
  frameRegistrations: 0,
  invalidate: vi.fn(),
}));
const spies = vi.hoisted(() => ({ meshes: [] as import("three").InstancedMesh[] }));

vi.mock("@react-three/fiber", () => ({
  useFrame: (cb: () => void) => {
    r3f.frame = cb;
    r3f.frameRegistrations += 1;
  },
  useThree: (sel: (s: { invalidate: () => void; camera?: import("three").Camera }) => unknown) =>
    sel({ invalidate: r3f.invalidate, camera: undefined }),
}));

vi.mock("./effectMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./effectMeshes")>();
  const track = <T extends { mesh: import("three").InstancedMesh }>(e: T): T => {
    spies.meshes.push(e.mesh);
    return e;
  };
  return {
    ...actual,
    createRippleMesh: (...a: Parameters<typeof actual.createRippleMesh>) => track(actual.createRippleMesh(...a)),
    createLampGlowMesh: (...a: Parameters<typeof actual.createLampGlowMesh>) => track(actual.createLampGlowMesh(...a)),
    createLampGroundLightMesh: (...a: Parameters<typeof actual.createLampGroundLightMesh>) => {
      const mesh = actual.createLampGroundLightMesh(...a);
      spies.meshes.push(mesh);
      return mesh;
    },
    createWindowGlowMesh: (...a: Parameters<typeof actual.createWindowGlowMesh>) => track(actual.createWindowGlowMesh(...a)),
    createFireworkMesh: (...a: Parameters<typeof actual.createFireworkMesh>) => track(actual.createFireworkMesh(...a)),
    createSkyLanternMesh: (...a: Parameters<typeof actual.createSkyLanternMesh>) => track(actual.createSkyLanternMesh(...a)),
    createChimneySmokeMesh: (...a: Parameters<typeof actual.createChimneySmokeMesh>) => track(actual.createChimneySmokeMesh(...a)),
    createFallingLeafMesh: (...a: Parameters<typeof actual.createFallingLeafMesh>) => track(actual.createFallingLeafMesh(...a)),
  };
});

let NOW = 2_000_000;
const layout = CHRISTMAS_VILLAGE_LAYOUT;
const CAPS: EffectPoolCaps = {
  ripple: 2,
  glow: 3,
  nudge: 3,
  windowGlow: 2,
  firework: 2,
  skyLantern: 2,
  chimneySmoke: 2,
  fallingLeaves: 2,
  sparkle: 2,
  confetti: 2,
};
const meshNamed = (name: string) => spies.meshes.filter((m) => m.name === name).at(-1)!;
const at = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
};

function ui(
  ref: React.Ref<SceneEffectsHandle>,
  opts: {
    readonly pools?: ObjectPoolManager;
    readonly tickRef?: RefObject<SceneEffectsTick | null>;
    readonly withLeafMaterial?: boolean;
    readonly lamps?: typeof layout.lamps;
    readonly drivesLampGlow?: boolean;
  } = {},
) {
  return (
    <SceneEffects
      handleRef={ref}
      pools={opts.pools ?? createObjectPoolManager(CAPS)}
      reducedMotion={false}
      waterSurfaceY={CHRISTMAS_TREE.groundY}
      lamps={opts.lamps ?? layout.lamps}
      lampHead={VILLAGE_LAMP_HEAD_PART}
      houseWindows={layout.houseWindows}
      windowsPerHouse={CHRISTMAS_WINDOWS_PER_HOUSE}
      windowPart={VILLAGE_HOUSE_WINDOW_PART}
      fireworkBaseY={CHRISTMAS_TREE.groundY}
      fireworkSparks={8}
      lightPreset="NIGHT"
      houseSmokeOrigins={CHRISTMAS_HOUSE_SMOKE_ORIGINS}
      smokePuffs={3}
      treeLeafAnchors={CHRISTMAS_PINE_LEAF_ANCHORS}
      leavesPerFall={4}
      leafMaterial={opts.withLeafMaterial === false ? undefined : VILLAGE_FOLIAGE_PARTS.FULL.leafClump.material}
      lampGroundFan={BLOB_SHADOW_TIER_GEOMETRY.LOW}
      now={() => NOW}
      tickRef={opts.tickRef}
      {...(opts.drivesLampGlow === undefined ? {} : { drivesLampGlow: opts.drivesLampGlow })}
    />
  );
}

beforeEach(() => {
  useDeviceStore.setState(useDeviceStore.getInitialState(), true); // sky launch choice: firework
  NOW = 2_000_000;
  r3f.frame = null;
  r3f.frameRegistrations = 0;
  r3f.invalidate.mockClear();
  spies.meshes.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SceneEffects without a river frame (MFW-114)", () => {
  it("FL1 no frame: a lamp lit with stretch 3 glows at its own head, like a stretch-0 lamp (no offset)", () => {
    const ref = createRef<SceneEffectsHandle>();
    render(ui(ref));
    expect(ref.current!.react("lamp", 0, null, 3)).toBe("lamp-glow");
    expect(ref.current!.react("lamp", 1, null, 0)).toBe("lamp-glow");
    r3f.frame!();
    const glow = meshNamed(SCENE_OBJECT_NAMES.lampGlows);
    expect(glow.count).toBe(2);
    const heads = [0, 1].map((i) => {
      const l = layout.lamps[i];
      return new Vector3(l.position.x, l.position.y + VILLAGE_LAMP_HEAD_PART.yOffset * l.scale, l.position.z);
    });
    const drawn = [at(glow, 0), at(glow, 1)];
    for (const head of heads) {
      expect(drawn.some((p) => p.distanceTo(head) < 1e-6)).toBe(true);
    }
  });

  it("FL2 no frame: a house lit with stretch −2 draws the same windows as stretch 0; its smoke starts at the chimney origin", () => {
    const ref = createRef<SceneEffectsHandle>();
    const first = render(ui(ref));
    expect(ref.current!.react("house", 1, null, -2)).toBe("house-lights");
    r3f.frame!();
    const windows = meshNamed(SCENE_OBJECT_NAMES.windowGlows);
    const n = windows.count;
    expect(n).toBe(CHRISTMAS_WINDOWS_PER_HOUSE);
    const offStretch = Array.from(windows.instanceMatrix.array.slice(0, n * 16));
    const puff = at(meshNamed(SCENE_OBJECT_NAMES.chimneySmoke), 0);
    const origin = CHRISTMAS_HOUSE_SMOKE_ORIGINS[1];
    expect(puff.x).toBeCloseTo(origin.x, 4);
    expect(puff.y).toBeCloseTo(origin.y, 4);
    expect(puff.z).toBeCloseTo(origin.z, 4);
    first.unmount();

    spies.meshes.length = 0;
    const fresh = createRef<SceneEffectsHandle>();
    render(ui(fresh));
    expect(fresh.current!.react("house", 1, null, 0)).toBe("house-lights");
    r3f.frame!();
    const stretch0 = meshNamed(SCENE_OBJECT_NAMES.windowGlows);
    expect(stretch0.count).toBe(n);
    expect(Array.from(stretch0.instanceMatrix.array.slice(0, n * 16))).toEqual(offStretch);
  });

  it("FL3 with tickRef: no frame callback; the tick runs the frame and reports a running effect", () => {
    const ref = createRef<SceneEffectsHandle>();
    const tickRef = createRef<SceneEffectsTick | null>() as RefObject<SceneEffectsTick | null>;
    render(ui(ref, { tickRef }));
    expect(r3f.frameRegistrations).toBe(0);
    expect(r3f.frame).toBeNull();
    expect(typeof tickRef.current).toBe("function");
    expect(tickRef.current!()).toBe(false); // idle

    const start = NOW;
    expect(ref.current!.react("sky", 0, { x: 1, z: 2 })).toBe("firework");
    expect(tickRef.current!()).toBe(true);
    const fireworks = meshNamed(SCENE_OBJECT_NAMES.fireworks);
    expect(fireworks.visible).toBe(true);
    NOW = start + fireworkDurationMs(false) - 1;
    expect(tickRef.current!()).toBe(true); // the last running frame
    NOW = start + fireworkDurationMs(false) + 1;
    // The frame that hides the firework reports nothing running (the unchanged frame body counts active bursts after the release).
    expect(tickRef.current!()).toBe(false);
    expect(fireworks.visible).toBe(false);
    expect(tickRef.current!()).toBe(false);
  });

  it("FL4 tick mode: unmount clears the tick and disposes the eight meshes once; a replaced tick is left alone", () => {
    const tickRef = createRef<SceneEffectsTick | null>() as RefObject<SceneEffectsTick | null>;
    const view = render(ui(createRef(), { tickRef }));
    const meshes = [...spies.meshes];
    expect(meshes).toHaveLength(8);
    const disposed = vi.spyOn(InstancedMesh.prototype, "dispose");
    view.unmount();
    expect(tickRef.current).toBeNull();
    expect(disposed).toHaveBeenCalledTimes(8);
    expect(new Set(disposed.mock.contexts)).toEqual(new Set(meshes));

    const other: SceneEffectsTick = () => false;
    const second = render(ui(createRef(), { tickRef }));
    expect(tickRef.current).not.toBe(other);
    tickRef.current = other;
    second.unmount();
    expect(tickRef.current).toBe(other);
  });

  it("FL5 the default leaf material is the village crown material, the same object as the river's", async () => {
    const { RIVER_FOLIAGE_PARTS } = await import("@/config/events/loyKrathong.river.config");
    expect(VILLAGE_FOLIAGE_PARTS.FULL.leafClump.material).toBe(RIVER_FOLIAGE_PARTS.FULL.leafClump.material);
    render(ui(createRef(), { withLeafMaterial: false }));
    const leaves = meshNamed(SCENE_OBJECT_NAMES.fallingLeaves);
    expect((leaves.material as MeshStandardMaterial).color.getHexString()).toBe(
      new Color(VILLAGE_FOLIAGE_PARTS.FULL.leafClump.material.color).getHexString(),
    );
  });

  it("FL6 drivesLampGlow={false}: the caller owns pools.glow (kept by the tick, lightLamp false, no lamp glow drawn); absent = released", () => {
    const EMPTY: typeof layout.lamps = [];
    const tickRef = createRef<SceneEffectsTick | null>() as RefObject<SceneEffectsTick | null>;
    const ref = createRef<SceneEffectsHandle>();
    const pools = createObjectPoolManager(CAPS);
    const owned = render(ui(ref, { tickRef, pools, lamps: EMPTY, drivesLampGlow: false }));
    const entry = pools.glow.acquire(NOW);
    entry.state.lampIndex = 0;
    entry.state.stretchIndex = 0;
    tickRef.current!();
    expect(entry.active).toBe(true);
    expect(ref.current!.lightLamp(0)).toBe(false);
    expect(ref.current!.react("lamp", 0, null)).toBeNull();
    expect(pools.glow.activeCount).toBe(1);
    expect(meshNamed(SCENE_OBJECT_NAMES.lampGlows).count).toBe(0);
    owned.unmount();

    const pools2 = createObjectPoolManager(CAPS);
    render(ui(createRef(), { tickRef, pools: pools2, lamps: EMPTY }));
    const other = pools2.glow.acquire(NOW);
    other.state.lampIndex = 0;
    tickRef.current!();
    expect(other.active).toBe(false);
  });
});
