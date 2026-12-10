import { act, cleanup, render, renderHook } from "@testing-library/react";
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_PINE_PARTS, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import { REDUCED_MOTION_TAP_CUE } from "@/config/gimmicks.config";
import { EFFECT_POOL_CAPS, FOLIAGE_TIERS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import { nudgeDurationMs } from "@/core/effects";
import type { InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { CHRISTMAS_PINE_FOLIAGE, CHRISTMAS_VILLAGE_TAP_TARGETS } from "@/components/models/christmas/christmasVillageTaps";
import { composeInstanceMatrix } from "../instancing";
import { SCENE_OBJECT_NAMES } from "../sceneObjectNames";
import { ChristmasVillageTaps, useChristmasVillageTaps, type ChristmasVillageTapsControl } from "./ChristmasVillageTaps";

const r3f = vi.hoisted(() => ({ useFrame: vi.fn(), invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useFrame: r3f.useFrame,
  useThree: (sel: (s: { invalidate: () => void; camera?: import("three").Camera }) => unknown) =>
    sel({ invalidate: r3f.invalidate, camera: undefined }),
}));

const spies = vi.hoisted(() => ({ meshes: [] as import("three").InstancedMesh[] }));
vi.mock("../effects/effectMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../effects/effectMeshes")>();
  return {
    ...actual,
    createWindowGlowMesh: (...a: Parameters<typeof actual.createWindowGlowMesh>) => {
      const e = actual.createWindowGlowMesh(...a);
      spies.meshes.push(e.mesh);
      return e;
    },
  };
});

let NOW = 5_000_000;
const now = () => NOW;
const K = CHRISTMAS_VILLAGE.pineClumps.length;
const PROXY_SELECTOR = `mesh[name^="${SCENE_OBJECT_NAMES.propTapPrefix}"]`;

function setup(mode: InteractionMode | null = "WORLD_EXPLORE") {
  const section = document.createElement("section");
  const sectionRef = { current: section };
  const hook = renderHook(({ m }: { m: InteractionMode | null }) => useChristmasVillageTaps(m, sectionRef), {
    initialProps: { m: mode },
  });
  const control = (): ChristmasVillageTapsControl => hook.result.current;
  const clumps = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), CHRISTMAS_PINE_FOLIAGE.clumps.length);
  const caps = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), CHRISTMAS_PINE_FOLIAGE.snowCaps.length);
  control().pineMeshes.clumps.current = clumps;
  control().pineMeshes.snowCaps.current = caps;
  return { section, hook, control, clumps, caps };
}

const restOf = (instances: typeof CHRISTMAS_PINE_FOLIAGE.clumps, i: number, part: { yOffset: number; yawOffsetRad: number }) =>
  composeInstanceMatrix(instances[i], part, new Matrix4());
const matrixAt = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return m;
};
const expectMatrixClose = (a: Matrix4, b: Matrix4) => a.elements.forEach((v, k) => expect(v).toBeCloseTo(b.elements[k], 6)); // float32 instance buffer

beforeEach(() => {
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
  useDeviceStore.setState({ qualityTier: "HIGH", lightPresetChoice: "NIGHT" });
  NOW = 5_000_000;
  r3f.useFrame.mockClear();
  r3f.invalidate.mockClear();
  spies.meshes.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ChristmasVillageTaps (MFW-114)", () => {
  it.each(QUALITY_TIERS)("CVT1 %s: distinct house / lamp taps stay within the tier's pool caps", (tier: RenderTier) => {
    useDeviceStore.setState({ qualityTier: tier });
    const { control } = setup();
    render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    for (let i = 0; i < 8; i++) {
      NOW += 10;
      control().onTapped("house", i, null);
    }
    expect(control().effectsRef.current!.activeCount("windowGlow")).toBe(EFFECT_POOL_CAPS[tier].windowGlow);
    for (let i = 0; i < 8; i++) control().onTapped("lamp", i, null);
    expect(control().effectsRef.current!.activeCount("glow")).toBe(Math.min(8, EFFECT_POOL_CAPS[tier].glow));
  });

  it("CVT2 no frame callback; the tick is registered after mount and cleared on unmount", () => {
    const { control } = setup();
    expect(control().tickRef.current).toBeNull();
    const view = render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    expect(typeof control().tickRef.current).toBe("function");
    expect(control().tickRef.current!()).toBe(false); // idle
    view.unmount();
    expect(control().tickRef.current).toBeNull();
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  it("CVT3 a house tap lights its windows and puffs smoke; the tick keeps running and draws the glows", () => {
    const { control, section } = setup();
    render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    control().onTapped("house", 0, null);
    expect(section.getAttribute("data-last-gimmick")).toBe("house-lights");
    expect(section.getAttribute("data-gimmick-count")).toBe("1");
    expect(control().effectsRef.current!.activeCount("windowGlow")).toBe(1);
    expect(control().effectsRef.current!.activeCount("chimneySmoke")).toBe(1);
    NOW += 50;
    expect(control().tickRef.current!()).toBe(true);
    const windows = spies.meshes.filter((m) => m.name === SCENE_OBJECT_NAMES.windowGlows).at(-1)!;
    expect(windows.count).toBeGreaterThan(0);
  });

  it("CVT4 a pine tap shakes only that pine (clumps and snow cap), drops leaves, and returns to rest after the nudge", () => {
    const { control, section, clumps, caps } = setup();
    const part = CHRISTMAS_PINE_PARTS[FOLIAGE_TIERS.HIGH.variant];
    render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    const start = NOW;
    control().onTapped("tree", 2, null);
    expect(section.getAttribute("data-last-gimmick")).toBe("tree-shake");
    expect(control().effectsRef.current!.activeCount("nudge")).toBe(1);
    expect(control().effectsRef.current!.activeCount("fallingLeaves")).toBe(1);
    NOW = start + nudgeDurationMs("tree", false) / 8;
    expect(control().tickRef.current!()).toBe(true);
    const { clumps: ci, snowCaps: si } = CHRISTMAS_PINE_FOLIAGE;
    for (let k = 0; k < ci.length; k++) {
      const rest = restOf(ci, k, part.clump);
      if (Math.floor(k / K) === 2) expect(matrixAt(clumps, k).equals(rest)).toBe(false);
      else expectMatrixClose(matrixAt(clumps, k), rest);
    }
    for (let i = 0; i < si.length; i++) {
      const rest = restOf(si, i, part.snowCap);
      if (i === 2) expect(matrixAt(caps, i).equals(rest)).toBe(false);
      else expectMatrixClose(matrixAt(caps, i), rest);
    }
    NOW = start + nudgeDurationMs("tree", false) + 1;
    control().tickRef.current!();
    control().tickRef.current!();
    for (let k = 2 * K; k < 3 * K; k++) expectMatrixClose(matrixAt(clumps, k), restOf(ci, k, part.clump));
    expectMatrixClose(matrixAt(caps, 2), restOf(si, 2, part.snowCap));
  });

  it("CVT5 reduced motion: a house lights without smoke; a pine scales up (no shear) without leaves", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { control, clumps } = setup();
    const part = CHRISTMAS_PINE_PARTS[FOLIAGE_TIERS.HIGH.variant];
    render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    control().onTapped("house", 1, null);
    expect(control().effectsRef.current!.activeCount("windowGlow")).toBe(1);
    expect(control().effectsRef.current!.activeCount("chimneySmoke")).toBe(0);
    control().onTapped("tree", 2, null);
    expect(control().effectsRef.current!.activeCount("fallingLeaves")).toBe(0);
    NOW += 50;
    control().tickRef.current!();
    const k = 2 * K;
    const rest = restOf(CHRISTMAS_PINE_FOLIAGE.clumps, k, part.clump);
    const s = REDUCED_MOTION_TAP_CUE.scale.tree;
    const expected = rest.clone().multiply(new Matrix4().makeScale(s, s, s));
    const got = matrixAt(clumps, k);
    expectMatrixClose(got, expected);
    expect(got.elements[4]).toBeCloseTo(rest.elements[4], 6);
    expect(got.elements[6]).toBeCloseTo(rest.elements[6], 6);
  });

  it("CVT6 lamp → lamp-glow; ground → firework or the sky-lantern choice; a ground tap without a point records nothing", () => {
    const { control, section } = setup();
    render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    control().onTapped("lamp", 3, null);
    expect(section.getAttribute("data-last-gimmick")).toBe("lamp-glow");
    control().onTapped("sky", 0, { x: 2, z: 1 });
    expect(section.getAttribute("data-last-gimmick")).toBe("firework");
    act(() => useDeviceStore.setState({ skyLaunchChoice: "skyLantern" }));
    control().onTapped("sky", 0, { x: 2, z: 1 });
    expect(section.getAttribute("data-last-gimmick")).toBe("sky-lantern");
    expect(section.getAttribute("data-gimmick-count")).toBe("3");
    control().onTapped("sky", 0, null);
    expect(section.getAttribute("data-last-gimmick")).toBe("sky-lantern");
    expect(section.getAttribute("data-gimmick-count")).toBe("3");
  });

  it("CVT7 proxies only in WORLD_EXPLORE with the base mounted; plazaTaps only when enabled", () => {
    const { control, hook } = setup("WORLD_EXPLORE");
    expect(control().enabled).toBe(true);
    expect(control().plazaTaps).toBeDefined();
    const view = render(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
    const proxies = [...view.container.querySelectorAll(PROXY_SELECTOR)];
    expect(proxies).toHaveLength(CHRISTMAS_VILLAGE_TAP_TARGETS.length); // 36 + 44 + 8 since MFW-158
    expect(proxies.map((p) => p.getAttribute("name"))).toEqual(CHRISTMAS_VILLAGE_TAP_TARGETS.map((t) => t.name));
    view.rerender(<ChristmasVillageTaps control={control()} baseMounted={false} now={now} />);
    expect(view.container.querySelectorAll(PROXY_SELECTOR)).toHaveLength(0);
    for (const m of ["RITUAL_RELEASE", "CUSTOMIZE", null] as const) {
      hook.rerender({ m });
      expect(control().enabled).toBe(false);
      expect(control().plazaTaps).toBeUndefined();
      view.rerender(<ChristmasVillageTaps control={control()} baseMounted now={now} />);
      expect(view.container.querySelectorAll(PROXY_SELECTOR)).toHaveLength(0);
    }
  });
});
