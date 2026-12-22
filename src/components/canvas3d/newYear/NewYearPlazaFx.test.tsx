import { act, cleanup, render } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { BoxGeometry, BufferGeometry, InstancedMesh, Material, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import {
  NEW_YEAR_CONFETTI_LOOK,
  NEW_YEAR_FIREWORK_SHOW,
  NEW_YEAR_SCULPTURE_GLOW_INDEX,
  NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "@/config/events/newYear.fx.config";
import { NEW_YEAR_SIGN_LIGHT } from "@/config/events/newYear.night.config";
import { NEW_YEAR_SKY, SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { FIREWORK_MIN_LAUNCH_INTERVAL_MS } from "@/config/gimmicks.config";
import { DRAG_START_DISTANCE_PX } from "@/config/interaction.config";
import { CONFETTI_PIECES_PER_BURST, EFFECT_POOL_CAPS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import type { ObjectPool } from "@/core/effects";
import { useDeviceStore } from "@/store/useDeviceStore";
import { SCENE_OBJECT_NAMES } from "../sceneObjectNames";
import {
  NEW_YEAR_CONFETTI_ORIGIN,
  NEW_YEAR_FIREWORK_BASE_Y,
  NEW_YEAR_LAUNCHPAD_POINTS,
  NEW_YEAR_LAUNCHPAD_TAP_TARGETS,
  NEW_YEAR_SCULPTURE_TAP_TARGET,
  signBaseIntensity,
} from "./newYearPlazaFx";
import { NewYearPlazaFx, type NewYearPlazaFxHandle, type NewYearPlazaFxTick } from "./NewYearPlazaFx";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";
import { NEW_YEAR_VILLAGE_TAP_TARGETS } from "./newYearVillageTaps";

const r3f = vi.hoisted(() => ({ useFrame: vi.fn(), invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useFrame: r3f.useFrame,
  useThree: (sel: (s: { invalidate: () => void; camera?: import("three").Camera }) => unknown) =>
    sel({ invalidate: r3f.invalidate, camera: undefined }),
}));

const spies = vi.hoisted(() => ({
  meshes: [] as import("three").InstancedMesh[],
  createConfettiMesh: 0,
  createFireworkMesh: 0,
  createObjectPoolManager: [] as unknown[],
}));
vi.mock("../effects/effectMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../effects/effectMeshes")>();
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
    createFireworkMesh: (...a: Parameters<typeof actual.createFireworkMesh>) => {
      spies.createFireworkMesh += 1;
      return track(actual.createFireworkMesh(...a));
    },
    createSkyLanternMesh: (...a: Parameters<typeof actual.createSkyLanternMesh>) => track(actual.createSkyLanternMesh(...a)),
    createChimneySmokeMesh: (...a: Parameters<typeof actual.createChimneySmokeMesh>) => track(actual.createChimneySmokeMesh(...a)),
    createFallingLeafMesh: (...a: Parameters<typeof actual.createFallingLeafMesh>) => track(actual.createFallingLeafMesh(...a)),
    createConfettiMesh: (...a: Parameters<typeof actual.createConfettiMesh>) => {
      spies.createConfettiMesh += 1;
      return track(actual.createConfettiMesh(...a));
    },
  };
});
vi.mock("@/core/effects", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/effects")>();
  return {
    ...actual,
    createObjectPoolManager: (...a: Parameters<typeof actual.createObjectPoolManager>) => {
      spies.createObjectPoolManager.push(a[0]);
      return actual.createObjectPoolManager(...a);
    },
  };
});

let NOW = 7_000_000;
/** FIREWORK_MIN_LAUNCH_INTERVAL_MS (1000 / 3) rounded up to a whole ms, so a float clock never lands just inside the interval. */
const STEP = Math.ceil(FIREWORK_MIN_LAUNCH_INTERVAL_MS);
const now = () => NOW;
const PAD_SELECTOR = `mesh[name^="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}"]`;
const SCULPTURE_SELECTOR = `mesh[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap}"]`;
const meshNamed = (name: string) => spies.meshes.filter((m) => m.name === name).at(-1)!;
const IDLE_KINDS = [
  SCENE_OBJECT_NAMES.ripples,
  SCENE_OBJECT_NAMES.lampGlows,
  SCENE_OBJECT_NAMES.lampGroundLights,
  SCENE_OBJECT_NAMES.windowGlows,
  SCENE_OBJECT_NAMES.skyLanterns,
  SCENE_OBJECT_NAMES.chimneySmoke,
  SCENE_OBJECT_NAMES.fallingLeaves,
];

/** The props React gave the DOM stub element (so a test can call the R3F onClick with an R3F-like event). */
function reactProps(el: Element): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
  if (!key) throw new Error("no React props on the element");
  return (el as unknown as Record<string, Record<string, unknown>>)[key];
}
function click(el: Element, delta = 0) {
  const stopPropagation = vi.fn();
  act(() => (reactProps(el).onClick as (e: unknown) => void)({ stopPropagation, delta }));
  return stopPropagation;
}
function activeEntries<T>(pool: ObjectPool<T>) {
  const out = [];
  for (let s = 0; s < pool.capacity; s++) if (pool.entryAt(s).active) out.push(pool.entryAt(s));
  return out.sort((a, b) => a.startedAtMs - b.startedAtMs);
}

function setup(enabled = true) {
  const section = document.createElement("section");
  const sectionRef = { current: section };
  const tickRef = createRef<NewYearPlazaFxTick | null>() as RefObject<NewYearPlazaFxTick | null>;
  const sculpture = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 1);
  const sculptureRef = { current: sculpture } as RefObject<InstancedMesh | null>;
  const handleRef = createRef<NewYearPlazaFxHandle>();
  const pools = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 3);
  pools.count = 2;
  const lampPoolsRef = { current: pools } as RefObject<InstancedMesh | null>;
  const lift = { current: 0 };
  const getSkyLift = () => lift.current;
  const ui = (on: boolean, signLit?: boolean, fireworkShowAtMs?: number | null) => (
    <NewYearPlazaFx
      enabled={on}
      signLit={signLit}
      fireworkShowAtMs={fireworkShowAtMs}
      getSkyLift={getSkyLift}
      lampPoolsRef={lampPoolsRef}
      tickRef={tickRef}
      sectionRef={sectionRef}
      sculptureRef={sculptureRef}
      shadows
      handleRef={handleRef}
      now={now}
    />
  );
  const view = render(ui(enabled));
  const material = sculpture.material as MeshStandardMaterial;
  return {
    section,
    tickRef,
    sculpture,
    material,
    pools,
    handleRef,
    view,
    lift,
    rerender: (on: boolean, signLit?: boolean, fireworkShowAtMs?: number | null) => view.rerender(ui(on, signLit, fireworkShowAtMs)),
  };
}

beforeEach(() => {
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
  useDeviceStore.setState({ qualityTier: "HIGH" });
  NOW = 7_000_000;
  r3f.useFrame.mockClear();
  r3f.invalidate.mockClear();
  spies.meshes.length = 0;
  spies.createConfettiMesh = 0;
  spies.createFireworkMesh = 0;
  spies.createObjectPoolManager.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("NewYearPlazaFx (MFW-149)", () => {
  it("NPF1 no frame callback; the launchpad part has 4 instances; the tick is set after mount and cleared on unmount", () => {
    const { tickRef, view } = setup();
    expect(r3f.useFrame).not.toHaveBeenCalled();
    const pads = view.container.querySelector(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpads}"]`)!;
    expect(pads).not.toBeNull();
    expect((reactProps(pads).args as unknown[])[2]).toBe(4);
    expect(typeof tickRef.current).toBe("function");
    expect(tickRef.current!()).toBe(false); // idle
    view.unmount();
    expect(tickRef.current).toBeNull();
  });

  it("NPF2 enabled: 4 pad proxies + 1 sculpture proxy, invisible, scaled as the targets; disabled: none (the pads stay)", () => {
    const { view, rerender } = setup();
    const pads = view.container.querySelectorAll(PAD_SELECTOR);
    expect(pads).toHaveLength(4);
    pads.forEach((el, i) => {
      expect(el.getAttribute("name")).toBe(NEW_YEAR_LAUNCHPAD_TAP_TARGETS[i].name);
      expect(reactProps(el).visible).toBe(false);
      expect(reactProps(el).scale).toEqual(NEW_YEAR_LAUNCHPAD_TAP_TARGETS[i].scale);
    });
    const box = view.container.querySelector(SCULPTURE_SELECTOR)!;
    expect(reactProps(box).visible).toBe(false);
    expect(reactProps(box).scale).toEqual(NEW_YEAR_SCULPTURE_TAP_TARGET.scale);
    rerender(false);
    expect(view.container.querySelectorAll(PAD_SELECTOR)).toHaveLength(0);
    expect(view.container.querySelectorAll(SCULPTURE_SELECTOR)).toHaveLength(0);
    expect(view.container.querySelector(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpads}"]`)).not.toBeNull();
  });

  it("NPF3 a pad tap launches the pooled firework from that pad and records it; a drag does nothing", () => {
    const { view, handleRef, section } = setup();
    const pad = view.container.querySelectorAll(PAD_SELECTOR)[2];
    const stop = click(pad);
    expect(stop).toHaveBeenCalledTimes(1);
    const fw = activeEntries(handleRef.current!.pools.firework);
    expect(fw).toHaveLength(1);
    expect(fw[0].state.x).toBeCloseTo(NEW_YEAR_LAUNCHPAD_POINTS[2].x, 12);
    expect(fw[0].state.z).toBeCloseTo(NEW_YEAR_LAUNCHPAD_POINTS[2].z, 12);
    expect(fw[0].state.y).toBe(NEW_YEAR_FIREWORK_BASE_Y);
    expect(section.getAttribute("data-new-year-fx")).toBe("firework");
    expect(section.getAttribute("data-new-year-fx-count")).toBe("1");
    NOW += STEP;
    const dragStop = click(pad, DRAG_START_DISTANCE_PX + 1);
    expect(dragStop).not.toHaveBeenCalled();
    expect(handleRef.current!.pools.activeCount("firework")).toBe(1);
    expect(section.getAttribute("data-new-year-fx-count")).toBe("1");
  });

  it("NPF4 colours cycle per launch; a launch within the WCAG interval is ignored", () => {
    const { view, handleRef, section } = setup();
    const pads = view.container.querySelectorAll(PAD_SELECTOR);
    for (let i = 0; i < 3; i++) {
      if (i > 0) NOW += STEP;
      click(pads[i]);
    }
    expect(activeEntries(handleRef.current!.pools.firework).map((e) => e.state.paletteIndex)).toEqual([0, 1, 2]);
    NOW += 10; // 10 ms after the third launch
    expect(handleRef.current!.launchFromPad(3)).toBe(false);
    expect(section.getAttribute("data-new-year-fx-count")).toBe("3");
    expect(handleRef.current!.launchFromPad(1.5)).toBe(false);
    expect(handleRef.current!.launchFromPad(4)).toBe(false);
  });

  it("NPF5 a sculpture tap glows the clay and rains confetti until both end; the other effect meshes stay idle", () => {
    const { view, handleRef, section, tickRef, material } = setup();
    const start = NOW;
    click(view.container.querySelector(SCULPTURE_SELECTOR)!);
    const pools = handleRef.current!.sculpturePools; // MFW-166: the 2027's own pools
    const glow = activeEntries(pools.glow);
    expect(glow).toHaveLength(1);
    expect(glow[0].state.lampIndex).toBe(NEW_YEAR_SCULPTURE_GLOW_INDEX);
    const confetti = activeEntries(pools.confetti);
    expect(confetti).toHaveLength(1);
    expect(confetti[0].state).toMatchObject(NEW_YEAR_CONFETTI_ORIGIN);
    expect(section.getAttribute("data-new-year-fx")).toBe("sculpture");
    const confettiMesh = meshNamed(SCENE_OBJECT_NAMES.confetti);
    const idle = () => IDLE_KINDS.forEach((name) => expect(meshNamed(name).visible, name).toBe(false));
    NOW = start + 200;
    expect(tickRef.current!()).toBe(true);
    expect(material.emissiveIntensity).toBeGreaterThan(0);
    expect(confettiMesh.visible).toBe(true);
    idle();
    NOW = start + Math.max(NEW_YEAR_CONFETTI_LOOK.durationMs, NEW_YEAR_SCULPTURE_GLOW_LOOK.durationMs) + 1;
    expect(tickRef.current!()).toBe(false);
    expect(material.emissiveIntensity).toBe(0);
    expect(confettiMesh.visible).toBe(false);
    idle();
  });

  it.each(QUALITY_TIERS)("NPF6 %s: 10 sculpture and 10 pad taps stay within the tier caps; glow = 1", (tier: RenderTier) => {
    useDeviceStore.setState({ qualityTier: tier });
    const { handleRef } = setup();
    const h = handleRef.current!;
    for (let i = 0; i < 10; i++) {
      h.tapSculpture();
      h.launchFromPad(i % 4);
      NOW += STEP;
    }
    const caps = EFFECT_POOL_CAPS[tier];
    expect(h.sculpturePools.activeCount("confetti")).toBeLessThanOrEqual(caps.confetti);
    expect(h.pools.activeCount("firework")).toBeLessThanOrEqual(caps.firework);
    expect(h.sculpturePools.activeCount("glow")).toBe(1);
    expect(h.pools.activeCount("glow")).toBe(0); // MFW-166: no lamp lit by a sculpture tap
    expect(meshNamed(SCENE_OBJECT_NAMES.confetti).count).toBe(0);
    expect(spies.meshes.filter((m) => m.name === SCENE_OBJECT_NAMES.confetti).at(-1)!.instanceMatrix.count).toBe(
      caps.confetti * CONFETTI_PIECES_PER_BURST[tier],
    );
  });

  it("NPF7 no new object per tap: no factory runs again and every pool slot keeps its object", () => {
    const { view, handleRef, tickRef } = setup();
    const { pools, sculpturePools } = handleRef.current!;
    const counts = [spies.createObjectPoolManager.length, spies.createConfettiMesh, spies.createFireworkMesh];
    expect(counts).toEqual([2, 1, 1]); // MFW-166: the village pools and the 2027's own pools
    const poolOf = (k: "firework" | "confetti" | "glow") => (k === "firework" ? pools : sculpturePools)[k] as ObjectPool<unknown>;
    const slots = (["firework", "confetti", "glow"] as const).map((k) => {
      const pool = poolOf(k);
      return Array.from({ length: pool.capacity }, (_, i) => pool.entryAt(i));
    });
    const pads = view.container.querySelectorAll(PAD_SELECTOR);
    const box = view.container.querySelector(SCULPTURE_SELECTOR)!;
    for (let i = 0; i < 20; i++) {
      NOW += STEP;
      click(i % 2 === 0 ? pads[i % 4] : box);
      tickRef.current!();
    }
    expect([spies.createObjectPoolManager.length, spies.createConfettiMesh, spies.createFireworkMesh]).toEqual(counts);
    expect(handleRef.current!.pools).toBe(pools);
    expect(handleRef.current!.sculpturePools).toBe(sculpturePools);
    (["firework", "confetti", "glow"] as const).forEach((k, j) => {
      const pool = poolOf(k);
      for (let i = 0; i < pool.capacity; i++) expect(pool.entryAt(i)).toBe(slots[j][i]);
    });
  });

  it("NPF8 reduced motion: a static glow at peak and confetti that does not move", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { handleRef, tickRef, material } = setup();
    const t = NOW;
    handleRef.current!.tapSculpture();
    const mesh = meshNamed(SCENE_OBJECT_NAMES.confetti);
    NOW = t + 50;
    expect(tickRef.current!()).toBe(true);
    expect(material.emissiveIntensity).toBe(NEW_YEAR_SCULPTURE_GLOW_LOOK.peakIntensity);
    const n = mesh.count;
    expect(n).toBeGreaterThan(0);
    const first = Array.from(mesh.instanceMatrix.array.slice(0, 16 * n));
    NOW = t + 450;
    expect(tickRef.current!()).toBe(true);
    expect(material.emissiveIntensity).toBe(NEW_YEAR_SCULPTURE_GLOW_LOOK.peakIntensity);
    expect(mesh.count).toBe(n);
    expect(Array.from(mesh.instanceMatrix.array.slice(0, 16 * n))).toEqual(first);
  });

  it("NPF9 a tier change disposes the old confetti mesh and makes pools with the new caps; unmount disposes the mesh and the proxies", () => {
    const { view } = setup();
    const high = meshNamed(SCENE_OBJECT_NAMES.confetti);
    const highGeometry = vi.spyOn(high.geometry, "dispose");
    act(() => useDeviceStore.setState({ qualityTier: "LOW" }));
    expect(highGeometry).toHaveBeenCalledTimes(1);
    expect(spies.createObjectPoolManager.at(-1)).toBe(EFFECT_POOL_CAPS.LOW);
    const low = meshNamed(SCENE_OBJECT_NAMES.confetti);
    expect(low).not.toBe(high);
    expect(low.instanceMatrix.count).toBe(EFFECT_POOL_CAPS.LOW.confetti * CONFETTI_PIECES_PER_BURST.LOW);
    const pad = view.container.querySelector(PAD_SELECTOR)!;
    const box = view.container.querySelector(SCULPTURE_SELECTOR)!;
    const sphere = reactProps(pad).geometry as BufferGeometry;
    const boxGeometry = reactProps(box).geometry as BufferGeometry;
    const proxyMaterial = reactProps(pad).material as Material;
    const disposed = [low.geometry, low.material as Material, sphere, boxGeometry, proxyMaterial].map((o) => vi.spyOn(o, "dispose"));
    const meshDispose = vi.spyOn(low, "dispose");
    view.unmount();
    for (const d of disposed) expect(d).toHaveBeenCalledTimes(1);
    expect(meshDispose).toHaveBeenCalledTimes(1);
  });
});

describe("NewYearPlazaFx village taps (MFW-166)", () => {
  const PROP_SELECTOR = `mesh[name^="${SCENE_OBJECT_NAMES.propTapPrefix}"]`;
  const GROUND_SELECTOR = `mesh[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.groundTap}"]`;

  it("NPF10 (MFW-172) signLit: dim, then a fade that keeps the frames coming, then lit and idle; dim again when the greeting ends", () => {
    const { tickRef, material, pools, rerender } = setup();
    expect(tickRef.current!()).toBe(false);
    expect([material.emissiveIntensity, pools.count]).toEqual([1, 2]); // the clay material is left as it is (black emissive)
    expect(material.emissive.getHex()).toBe(0);
    r3f.invalidate.mockClear();
    rerender(true, true);
    expect(r3f.invalidate).toHaveBeenCalled(); // the demand loop draws the change
    expect(tickRef.current!()).toBe(true);
    NOW += NEW_YEAR_SIGN_LIGHT.fadeMs / 2;
    expect(tickRef.current!()).toBe(true);
    expect(material.emissiveIntensity).toBeCloseTo(signBaseIntensity(0.5), 9);
    NOW += NEW_YEAR_SIGN_LIGHT.fadeMs;
    expect(tickRef.current!()).toBe(false);
    expect(material.emissiveIntensity).toBeCloseTo(NEW_YEAR_SIGN_LIGHT.litIntensity, 9);
    expect(pools.count).toBe(3);
    // Reduced motion: no fade.
    act(() => useDeviceStore.setState({ reducedMotion: true }));
    rerender(true, false);
    expect(tickRef.current!()).toBe(false);
    expect([material.emissiveIntensity, pools.count]).toEqual([NEW_YEAR_SIGN_LIGHT.dimIntensity, 2]);
  });

  it("NVT1 WORLD_EXPLORE mounts one proxy per village target and the ground disc; none otherwise", () => {
    const { view, rerender } = setup();
    expect(view.container.querySelectorAll(PROP_SELECTOR)).toHaveLength(NEW_YEAR_VILLAGE_TAP_TARGETS.length);
    expect(view.container.querySelectorAll(GROUND_SELECTOR)).toHaveLength(1);
    rerender(false);
    expect(view.container.querySelectorAll(PROP_SELECTOR)).toHaveLength(0);
    expect(view.container.querySelectorAll(GROUND_SELECTOR)).toHaveLength(0);
  });

  it("NVT2 a house lights its windows and smokes; a lamp glows without touching the 2027 glow; a pine shakes", () => {
    const { section, handleRef, tickRef } = setup();
    const h = handleRef.current!;
    act(() => void h.tapVillage("house", 0, null));
    expect(section.getAttribute("data-last-gimmick")).toBe("house-lights");
    expect(h.pools.activeCount("windowGlow")).toBeGreaterThan(0);
    expect(h.pools.activeCount("chimneySmoke")).toBeGreaterThan(0);
    act(() => void h.tapVillage("lamp", 2, null));
    expect(section.getAttribute("data-last-gimmick")).toBe("lamp-glow");
    expect(activeEntries(h.pools.glow).map((e) => e.state.lampIndex)).toEqual([2]);
    expect(h.sculpturePools.activeCount("glow")).toBe(0);
    act(() => void h.tapVillage("tree", 1, null));
    expect(section.getAttribute("data-last-gimmick")).toBe("tree-shake");
    expect(h.pools.activeCount("nudge")).toBeGreaterThan(0);
    expect(section.getAttribute("data-gimmick-count")).toBe("3");
    expect(tickRef.current!()).toBe(true);
  });

  it("NVT3 an empty-ground tap launches the New Year firework at the tap point; a drag or a proxy along the ray does not", () => {
    const { view, section, handleRef } = setup();
    const ground = view.container.querySelector(GROUND_SELECTOR)!;
    const onClick = reactProps(ground).onClick as (e: unknown) => void;
    const object = new Object3D();
    const event = (extra: Record<string, unknown>) => ({ stopPropagation: vi.fn(), delta: 0, point: new Vector3(0.5, 0, 1), object, ...extra });
    const dragged = event({ delta: DRAG_START_DISTANCE_PX + 1 });
    act(() => onClick(dragged));
    expect(handleRef.current!.pools.activeCount("firework")).toBe(0);
    const behindProxy = event({ intersections: [{ object: Object.assign(new Object3D(), { name: `${SCENE_OBJECT_NAMES.propTapPrefix}house-0` }) }] });
    act(() => onClick(behindProxy));
    expect(handleRef.current!.pools.activeCount("firework")).toBe(0);
    for (const name of [`${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}1`, NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap]) {
      const behindPlazaFx = event({ intersections: [{ object: Object.assign(new Object3D(), { name }) }] });
      act(() => onClick(behindPlazaFx));
      expect(behindPlazaFx.stopPropagation).not.toHaveBeenCalled();
    }
    expect(handleRef.current!.pools.activeCount("firework")).toBe(0);
    // Behind the sky plane the backdrop covers the disc: not a ground tap.
    const behindSky = event({ point: new Vector3(0, 0, SKY_PLANE_Z - 0.01) });
    act(() => onClick(behindSky));
    expect(behindSky.stopPropagation).not.toHaveBeenCalled();
    expect(handleRef.current!.pools.activeCount("firework")).toBe(0);
    const tap = event({});
    act(() => onClick(tap));
    expect(tap.stopPropagation).toHaveBeenCalled();
    expect(section.getAttribute("data-last-gimmick")).toBe("firework");
    const fw = activeEntries(handleRef.current!.pools.firework);
    expect(fw).toHaveLength(1);
    expect(fw[0].state).toMatchObject({ x: 0.5, z: 1 });
  });

  it("NVT5 a village proxy in front of a pad or the 2027 lets the tap go on; alone it takes the tap", () => {
    const { view, section } = setup();
    const lamp = view.container.querySelector(`mesh[name^="${SCENE_OBJECT_NAMES.propTapPrefix}lamp-"]`)!;
    const onClick = reactProps(lamp).onClick as (e: unknown) => void;
    const hit = (name: string) => ({ object: Object.assign(new Object3D(), { name }) });
    const event = (names: string[]) => ({ stopPropagation: vi.fn(), delta: 0, intersections: [hit(lamp.getAttribute("name")!), ...names.map(hit)] });
    for (const behind of [`${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}3`, NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap]) {
      const e = event([behind]);
      act(() => onClick(e));
      expect(e.stopPropagation).not.toHaveBeenCalled();
      expect(section.getAttribute("data-last-gimmick")).toBeNull();
    }
    const alone = event([NEW_YEAR_PLAZA_FX_OBJECT_NAMES.groundTap]);
    act(() => onClick(alone));
    expect(alone.stopPropagation).toHaveBeenCalled();
    expect(section.getAttribute("data-last-gimmick")).toBe("lamp-glow");
  });

  it("NVT4 no new object per village tap: the pools and every slot stay", () => {
    const { handleRef, tickRef } = setup();
    const { pools } = handleRef.current!;
    const made = spies.createObjectPoolManager.length;
    const slots = (["windowGlow", "chimneySmoke", "glow", "nudge"] as const).map((k) => {
      const pool = pools[k] as ObjectPool<unknown>;
      return Array.from({ length: pool.capacity }, (_, i) => pool.entryAt(i));
    });
    const kinds = ["house", "lamp", "tree"] as const;
    for (let i = 0; i < 30; i++) {
      NOW += STEP;
      act(() => void handleRef.current!.tapVillage(kinds[i % 3], i % 5, null));
      tickRef.current!();
    }
    expect(spies.createObjectPoolManager.length).toBe(made);
    (["windowGlow", "chimneySmoke", "glow", "nudge"] as const).forEach((k, j) => {
      const pool = pools[k] as ObjectPool<unknown>;
      for (let i = 0; i < pool.capacity; i++) expect(pool.entryAt(i)).toBe(slots[j][i]);
      expect(pool.activeCount).toBeLessThanOrEqual(pool.capacity);
    });
  });
});

describe("the midnight firework show (MFW-148)", () => {
  const { intervalMs, padOrder, burstHeights, still } = NEW_YEAR_FIREWORK_SHOW;
  const FRAME = 50;
  /** Draws frames until `untilMs` after midnight; returns whether the last one asked for another. */
  function play(s: ReturnType<typeof setup>, midnight: number, untilMs: number, each?: () => void): boolean {
    let more = false;
    for (; NOW <= midnight + untilMs; NOW += FRAME) {
      more = s.tickRef.current!();
      each?.();
    }
    return more;
  }

  it.each(QUALITY_TIERS)("NYFS1 %s: the whole show runs on the pooled objects, within the cap and the flash limit, then goes idle", (tier) => {
    useDeviceStore.setState({ qualityTier: tier });
    const s = setup();
    const pool = s.handleRef.current!.pools.firework;
    const slots = Array.from({ length: pool.capacity }, (_, i) => pool.entryAt(i));
    const factories = () => [spies.createObjectPoolManager.length, spies.createConfettiMesh, spies.createFireworkMesh];
    const made = factories();
    const midnight = NOW;
    s.rerender(true, true, midnight);
    const starts = new Set<number>();
    let framesBetween = true;
    play(s, midnight, newYearCountdownConfig.showMs - 2 * intervalMs[tier], () => {
      const active = activeEntries(pool);
      expect(active.length).toBeLessThanOrEqual(EFFECT_POOL_CAPS[tier].firework);
      active.forEach((e) => starts.add(e.startedAtMs));
      framesBetween &&= s.tickRef.current!();
    });
    expect(framesBetween).toBe(true); // the demand loop stays awake between two launches
    expect(play(s, midnight, newYearCountdownConfig.showMs, () => activeEntries(pool).forEach((e) => starts.add(e.startedAtMs)))).toBe(false);
    const times = [...starts].sort((a, b) => a - b);
    expect(times).toEqual(times.map((_, i) => midnight + i * intervalMs[tier])); // on the synced schedule, not on the frame
    expect(s.section.dataset.fireworkShowLaunches).toBe(String(times.length));
    expect(pool.activeCount).toBe(0);
    expect(factories()).toEqual(made);
    slots.forEach((entry, i) => expect(pool.entryAt(i)).toBe(entry));
  });

  it("NYFS2 a late visitor joins in progress, from the scheduled pad, colour and height; higher up it bursts that much higher", () => {
    const s = setup();
    s.lift.current = 7;
    const midnight = NOW - 3 * intervalMs.HIGH - 400;
    s.rerender(true, true, midnight);
    expect(s.tickRef.current!()).toBe(true);
    const [entry, ...others] = activeEntries(s.handleRef.current!.pools.firework);
    expect(others).toHaveLength(0);
    expect(entry.startedAtMs).toBe(NOW - 400);
    const at = NEW_YEAR_LAUNCHPAD_POINTS[padOrder[3]];
    expect(entry.state).toMatchObject({ x: at.x, z: at.z, y: NEW_YEAR_FIREWORK_BASE_Y, paletteIndex: 3, burstHeight: burstHeights[3] + 7 });
  });

  it("NYFS3 launchpad and ground taps rest during the show; the 2027 still answers; the pads work again after it", () => {
    const s = setup();
    s.rerender(true, true, NOW);
    s.tickRef.current!();
    NOW += STEP;
    click(s.view.container.querySelectorAll(PAD_SELECTOR)[1]);
    expect(s.handleRef.current!.launchFromPad(0)).toBe(false);
    expect(s.handleRef.current!.pools.activeCount("firework")).toBe(1); // the show's own
    expect(s.section.hasAttribute("data-new-year-fx")).toBe(false);
    click(s.view.container.querySelector(SCULPTURE_SELECTOR)!);
    expect(s.section.dataset.newYearFx).toBe("sculpture");
    s.rerender(true, true, null);
    NOW += STEP;
    expect(s.handleRef.current!.launchFromPad(0)).toBe(true);
  });

  it("NYFS4 a tier step-down mid-show switches to the slower pace, in progress", () => {
    const s = setup();
    const midnight = NOW;
    s.rerender(true, true, midnight);
    play(s, midnight, 10_000);
    act(() => useDeviceStore.setState({ qualityTier: "LOW" }));
    const pool = s.handleRef.current!.pools.firework;
    expect(pool.capacity).toBe(EFFECT_POOL_CAPS.LOW.firework);
    const starts = new Set<number>();
    play(s, midnight, 20_000, () => activeEntries(pool).forEach((e) => starts.add(e.startedAtMs - midnight)));
    const [first, ...rest] = [...starts];
    expect(first).toBeGreaterThanOrEqual(3 * intervalMs.LOW);
    expect(rest).toEqual([4, 5, 6, 7].map((i) => i * intervalMs.LOW));
  });

  it("NYFS5 the show can end at any moment: no firework is left and no more frames are asked for", () => {
    const s = setup();
    const midnight = NOW;
    s.rerender(true, true, midnight);
    play(s, midnight, 5_000);
    expect(meshNamed(SCENE_OBJECT_NAMES.fireworks).visible).toBe(true);
    r3f.invalidate.mockClear();
    s.rerender(true, true, null);
    expect(r3f.invalidate).toHaveBeenCalled(); // one frame to clear the sky
    s.tickRef.current!(); // the sign may still be fading in
    expect(meshNamed(SCENE_OBJECT_NAMES.fireworks).visible).toBe(false);
    NOW += 10_000;
    s.tickRef.current!();
    expect(s.tickRef.current!()).toBe(false);
  });

  it.each(QUALITY_TIERS)("NYFS6 %s reduced motion: still fireworks for the whole show, no launch, no motion, no frames", (tier) => {
    useDeviceStore.setState({ reducedMotion: true, qualityTier: tier });
    const s = setup();
    const midnight = NOW;
    s.rerender(true, true, midnight);
    const mesh = meshNamed(SCENE_OBJECT_NAMES.fireworks);
    const draw = () => {
      expect(s.tickRef.current!()).toBe(false);
      return Array.from(mesh.instanceMatrix.array.slice(0, 16 * mesh.count));
    };
    const first = draw();
    expect(first.length).toBeGreaterThan(0);
    expect(s.handleRef.current!.pools.activeCount("firework")).toBe(Math.min(still.bursts.length, EFFECT_POOL_CAPS[tier].firework));
    NOW = midnight + newYearCountdownConfig.showMs - 1;
    expect(draw()).toEqual(first);
    expect(s.section.dataset.fireworkShowLaunches).toBeUndefined();
    const heights = () => activeEntries(s.handleRef.current!.pools.firework).map((e) => e.state.burstHeight);
    const atPlaza = heights();
    s.lift.current = NEW_YEAR_SKY.rowPitch + 1; // looking at the zone above: a whole zone up, not with every drag step
    draw();
    heights().forEach((h, i) => expect(h).toBeCloseTo(atPlaza[i]! + NEW_YEAR_SKY.rowPitch, 9));
    s.rerender(true, true, null);
    s.tickRef.current!();
    expect(mesh.visible).toBe(false);
  });
});
