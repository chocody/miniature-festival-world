import { act, cleanup, render } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedMesh } from "three";
import { CHRISTMAS_HANG_MOTION, CHRISTMAS_HANG_SPARKLE_LOOK, CHRISTMAS_HANG_SPARKLE_NAME } from "@/config/events/christmas.hang.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { EFFECT_POOL_CAPS, SPARKLE_PARTICLES_PER_BURST, type QualityTier } from "@/config/performance.config";
import type { ObjectPoolManager } from "@/core/effects/objectPoolManager";
import type { HangMotionFrame } from "@/core/effects/treeHangMotion";
import type { InteractionMode } from "@/core/interaction";
import type { RitualEvent, SavedRelease, TreeSlot } from "@/core/ritual/ritualStateMachine";
import { slotsOfBand } from "@/core/world/growingTree";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import type { ChristmasHangMeshHandle } from "./ChristmasHangMesh";
import { ChristmasHangMotion, type HangFrameTick } from "./ChristmasHangMotion";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));

const created = vi.hoisted(() => ({ meshes: [] as InstancedMesh[], pools: [] as ObjectPoolManager[] }));
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class RecordingInstancedMesh extends actual.InstancedMesh {
    constructor(...args: ConstructorParameters<typeof actual.InstancedMesh>) {
      super(...args);
      created.meshes.push(this);
    }
  }
  return { ...actual, InstancedMesh: RecordingInstancedMesh };
});
vi.mock("@/core/effects/objectPoolManager", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/effects/objectPoolManager")>();
  return {
    ...actual,
    createObjectPoolManager: (...args: Parameters<typeof actual.createObjectPoolManager>) => {
      const m = actual.createObjectPoolManager(...args);
      created.pools.push(m);
      return m;
    },
  };
});

const TREE = CHRISTMAS_TREE;
const CFG = CHRISTMAS_HANG_MOTION;
const LOOK = CHRISTMAS_HANG_SPARKLE_LOOK;
const FLIGHT = CFG.flight.durationMs;
const MOVE = CFG.move.durationMs;
const SWING = CFG.swing.durationMs;
const band3 = slotsOfBand(TREE, 3);
const A = band3[0];
/** A slot on the neighbour tier of A, same band (a server move inside the band). */
const B = band3.find((s) => s.tierId !== A.tierId)!;
const C4 = slotsOfBand(TREE, 4)[0];

let NOW = 1000;
const section = () => document.querySelector("section")!;
const hooks = () => ({
  motion: section().dataset.hangMotion,
  moves: section().dataset.hangMoves,
  sparkles: section().dataset.hangSparkles,
});
const ritual = () => useUIStore.getState().ritual;
const dispatch = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
const pools = () => created.pools[created.pools.length - 1];
const sparkleMesh = () => created.meshes.filter((m) => m.name === CHRISTMAS_HANG_SPARKLE_NAME).at(-1)!;

interface FakeHandle extends ChristmasHangMeshHandle {
  setMotion: ReturnType<typeof vi.fn<(frame: Readonly<HangMotionFrame> | null) => void>>;
}
function fakeHandle(): FakeHandle {
  return {
    show: vi.fn(),
    setMotion: vi.fn<(frame: Readonly<HangMotionFrame> | null) => void>(),
    slotPointInto: vi.fn((out: { x: number; y: number; z: number }) => {
      out.x = 1;
      out.y = 2;
      out.z = 3;
      return true;
    }),
  };
}
const lastMotion = (h: FakeHandle) => h.setMotion.mock.calls.at(-1)?.[0];

interface Mounted {
  handle: FakeHandle;
  tickRef: RefObject<HangFrameTick | null>;
  tick: (at?: number) => boolean;
  rerender: (bandCount: number, mode?: InteractionMode | null) => void;
  unmount: () => void;
}

function mount(bandCount = 3, mode: InteractionMode | null = "RITUAL_RELEASE"): Mounted {
  const handle = fakeHandle();
  const meshRef = { current: handle } as RefObject<ChristmasHangMeshHandle | null>;
  const tickRef = createRef<HangFrameTick | null>() as RefObject<HangFrameTick | null>;
  const sectionRef = createRef<HTMLElement>() as RefObject<HTMLElement | null>;
  const ui = (n: number, m: InteractionMode | null) => (
    <section ref={sectionRef}>
      <ChristmasHangMotion mode={m} bandCount={n} meshRef={meshRef} tickRef={tickRef} sectionRef={sectionRef} />
    </section>
  );
  const view = render(ui(bandCount, mode));
  return {
    handle,
    tickRef,
    tick: (at) => {
      if (at !== undefined) NOW = at;
      let r = false;
      act(() => {
        r = tickRef.current!(NOW);
      });
      return r;
    },
    rerender: (n, m = mode) => view.rerender(ui(n, m)),
    unmount: () => view.unmount(),
  };
}

const saved = (coord: TreeSlot, zoneId = 3, attempt = ritual().attempt): SavedRelease => ({
  id: `own-${attempt}`,
  zoneId,
  coord: { ...coord },
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
function startAndLand(landing: TreeSlot = A): number {
  const attempt = ritual().attempt + 1;
  dispatch({ type: "RELEASE_STARTED", attempt, origin: { kind: "hang", candidate: landing } });
  dispatch({ type: "LANDING_RESOLVED", attempt, landing, collided: false });
  return attempt;
}

beforeEach(() => {
  created.meshes.length = 0;
  created.pools.length = 0;
  r3f.invalidate.mockClear();
  NOW = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => NOW);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH", reducedMotion: false }, true);
  useUIStore.setState({ ...useUIStore.getInitialState() }, true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ChristmasHangMotion (MFW-108)", () => {
  it("HMX1 flight → touch down + sparkle → swing → rest settles the saved ritual", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    expect(ritual().touchedDown).toBe(false);
    expect(lastMotion(h.handle)?.out).toBe(CFG.flight.outward);
    expect(hooks().motion).toBe("flight");
    expect(h.tick(t0 + FLIGHT)).toBe(true);
    expect(ritual().touchedDown).toBe(true);
    expect(pools().activeCount("sparkle")).toBe(1);
    expect(hooks()).toEqual({ motion: "swing", moves: "0", sparkles: "1" });
    dispatch({ type: "SAVED", attempt, saved: saved(A) });
    expect(ritual().phase).toBe("RELEASING");
    h.tick(t0 + FLIGHT + SWING);
    expect(hooks().motion).toBe("rest");
    expect(ritual().phase).toBe("RELEASED");
    expect(lastMotion(h.handle)).toBeNull();
    expect(h.tick(t0 + FLIGHT + SWING + LOOK.durationMs + 1)).toBe(false);
  });

  it("HMX2 (F) reduced motion: instant touch down and settle, never a motion frame, a static sparkle for the hold", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const h = mount();
    const attempt = startAndLand(A);
    expect(ritual().touchedDown).toBe(true);
    expect(hooks().motion).toBe("rest");
    dispatch({ type: "SAVED", attempt, saved: saved(A) });
    expect(ritual().phase).toBe("RELEASED");
    expect(h.handle.setMotion.mock.calls.every(([f]) => f === null)).toBe(true);
    const t0 = NOW;
    h.tick(t0);
    expect(hooks().sparkles).toBe("1");
    const first = Array.from(sparkleMesh().instanceMatrix.array);
    expect(sparkleMesh().visible).toBe(true);
    h.tick(t0 + LOOK.reducedMotionHoldMs - 1);
    expect(Array.from(sparkleMesh().instanceMatrix.array)).toEqual(first);
    h.tick(t0 + LOOK.reducedMotionHoldMs);
    expect(sparkleMesh().visible).toBe(false);
    expect(h.handle.setMotion.mock.calls.every(([f]) => f === null)).toBe(true);
  });

  it("HMX3 a server move inside the band after arrival hops from the landing and sparkles again", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    h.tick(t0 + FLIGHT);
    NOW = t0 + FLIGHT + 100;
    dispatch({ type: "SAVED", attempt, saved: { ...saved(B), movedByServer: true } });
    expect(hooks().motion).toBe("move");
    expect(hooks().moves).toBe("1");
    const f = lastMotion(h.handle)!;
    expect(f.from).toEqual(A);
    expect(f.blend).toBe(0);
    h.tick(NOW + MOVE);
    expect(hooks().sparkles).toBe("2");
    expect(hooks().motion).toBe("swing");
    h.tick(NOW + SWING);
    expect(ritual().phase).toBe("RELEASED");
  });

  it("HMX4 a move saved during the flight starts at the flight end with no sparkle; one after the move", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    NOW = t0 + FLIGHT / 2;
    dispatch({ type: "SAVED", attempt, saved: { ...saved(B), movedByServer: true } });
    expect(hooks().motion).toBe("flight");
    h.tick(t0 + FLIGHT);
    expect(hooks()).toEqual({ motion: "move", moves: "1", sparkles: "0" });
    expect(ritual().touchedDown).toBe(true);
    h.tick(t0 + FLIGHT + MOVE);
    expect(hooks().sparkles).toBe("1");
    h.tick(t0 + FLIGHT + MOVE + SWING);
    expect(ritual().phase).toBe("RELEASED");
  });

  it("HMX5 no new effect object per tap: 10 hang cycles reuse the one mesh, pool manager, entries and frame", () => {
    const h = mount();
    const meshesBefore = created.meshes.length;
    expect(created.pools).toHaveLength(1);
    const pool = pools().sparkle;
    const entries = Array.from({ length: pool.capacity }, (_, i) => pool.entryAt(i));
    const states = entries.map((e) => e.state);
    for (let i = 0; i < 10; i++) {
      const t0 = NOW;
      const attempt = startAndLand(A);
      h.tick(t0 + FLIGHT);
      if (i % 2 === 0) {
        dispatch({ type: "SAVE_FAILED", attempt, error: { kind: "network" } });
      } else {
        dispatch({ type: "SAVED", attempt, saved: saved(A) });
        h.tick(t0 + FLIGHT + SWING);
        expect(ritual().phase).toBe("RELEASED");
      }
      dispatch({ type: "RESET" });
      NOW += 10;
      expect(pools().activeCount("sparkle")).toBeLessThanOrEqual(EFFECT_POOL_CAPS.HIGH.sparkle);
    }
    expect(created.meshes.length).toBe(meshesBefore);
    expect(created.pools).toHaveLength(1);
    for (let i = 0; i < pool.capacity; i++) {
      expect(pool.entryAt(i)).toBe(entries[i]);
      expect(pool.entryAt(i).state).toBe(states[i]);
    }
    const frames = new Set(h.handle.setMotion.mock.calls.map(([f]) => f).filter((f) => f !== null));
    expect(frames.size).toBe(1);
  });

  it("HMX6 (perf) a tier change disposes the old mesh once and sizes the new one; unmount disposes and clears the hooks", () => {
    const h = mount();
    startAndLand(A);
    const high = sparkleMesh();
    let disposed = 0;
    high.addEventListener("dispose", () => (disposed += 1));
    act(() => useDeviceStore.setState({ qualityTier: "LOW" as QualityTier }));
    expect(disposed).toBe(1);
    const low = sparkleMesh();
    expect(low).not.toBe(high);
    expect(low.instanceMatrix.count).toBe(EFFECT_POOL_CAPS.LOW.sparkle * SPARKLE_PARTICLES_PER_BURST.LOW);
    expect(hooks().motion).toBe("flight");
    const counts = { mesh: 0, geometry: 0, material: 0 };
    low.addEventListener("dispose", () => (counts.mesh += 1));
    low.geometry.addEventListener("dispose", () => (counts.geometry += 1));
    (low.material as unknown as { addEventListener: (t: "dispose", f: () => void) => void }).addEventListener(
      "dispose",
      () => (counts.material += 1),
    );
    const el = section();
    h.unmount();
    expect(counts).toEqual({ mesh: 1, geometry: 1, material: 1 });
    expect(h.tickRef.current).toBeNull();
    expect(el.dataset.hangMotion).toBeUndefined();
    expect(el.dataset.hangMoves).toBeUndefined();
    expect(el.dataset.hangSparkles).toBeUndefined();
  });

  it("HMX7 a failed save mid-flight puts the ornament at rest; later ticks dispatch nothing", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    NOW = t0 + FLIGHT / 2;
    dispatch({ type: "SAVE_FAILED", attempt, error: { kind: "network" } });
    expect(lastMotion(h.handle)).toBeNull();
    expect(hooks().motion).toBe("idle");
    const before = ritual();
    h.tick(t0 + FLIGHT);
    h.tick(t0 + FLIGHT + SWING);
    expect(ritual()).toBe(before);
  });

  it("HMX8 a save on band 4 (not drawn at N = 3) moves the ornament once the tree grows to 4; RELEASED after the swing", () => {
    const h = mount(3);
    const t0 = NOW;
    const attempt = startAndLand(A);
    h.tick(t0 + FLIGHT);
    dispatch({ type: "SAVED", attempt, saved: { ...saved(C4, 4), movedByServer: true } });
    expect(hooks().motion).toBe("swing");
    act(() => h.rerender(4));
    expect(hooks().motion).toBe("move");
    expect(lastMotion(h.handle)!.from).toEqual(A);
    const t1 = NOW;
    h.tick(t1 + MOVE);
    h.tick(t1 + MOVE + SWING);
    expect(ritual().phase).toBe("RELEASED");
  });

  it("HMX9 a landing on a band the tree does not draw touches down at once (instant timing), no tick", () => {
    mount(3);
    startAndLand(C4);
    expect(ritual().touchedDown).toBe(true);
    expect(hooks().motion).toBe("idle");
  });
});
