import { act, cleanup, render } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { BoxGeometry, BufferGeometry, InstancedMesh, Material, MeshStandardMaterial } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NEW_YEAR_CONFETTI_LOOK,
  NEW_YEAR_SCULPTURE_GLOW_INDEX,
  NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "@/config/events/newYear.fx.config";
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
} from "./newYearPlazaFx";
import { NewYearPlazaFx, type NewYearPlazaFxHandle, type NewYearPlazaFxTick } from "./NewYearPlazaFx";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";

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
  const ui = (on: boolean) => (
    <NewYearPlazaFx
      enabled={on}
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
  return { section, tickRef, sculpture, material, handleRef, view, rerender: (on: boolean) => view.rerender(ui(on)) };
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
    const pools = handleRef.current!.pools;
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
    expect(h.pools.activeCount("confetti")).toBeLessThanOrEqual(caps.confetti);
    expect(h.pools.activeCount("firework")).toBeLessThanOrEqual(caps.firework);
    expect(h.pools.activeCount("glow")).toBe(1);
    expect(meshNamed(SCENE_OBJECT_NAMES.confetti).count).toBe(0);
    expect(spies.meshes.filter((m) => m.name === SCENE_OBJECT_NAMES.confetti).at(-1)!.instanceMatrix.count).toBe(
      caps.confetti * CONFETTI_PIECES_PER_BURST[tier],
    );
  });

  it("NPF7 no new object per tap: no factory runs again and every pool slot keeps its object", () => {
    const { view, handleRef, tickRef } = setup();
    const pools = handleRef.current!.pools;
    const counts = [spies.createObjectPoolManager.length, spies.createConfettiMesh, spies.createFireworkMesh];
    expect(counts).toEqual([1, 1, 1]);
    const slots = (["firework", "confetti", "glow"] as const).map((k) => {
      const pool = pools[k] as ObjectPool<unknown>;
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
    (["firework", "confetti", "glow"] as const).forEach((k, j) => {
      const pool = pools[k] as ObjectPool<unknown>;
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
