import { act, cleanup, render } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedMesh } from "three";
import {
  NEW_YEAR_STAR_MOTION,
  NEW_YEAR_STAR_SPARKLE_LOOK,
  NEW_YEAR_STAR_SPARKLE_NAME,
} from "@/config/events/newYear.flight.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { EFFECT_POOL_CAPS, SPARKLE_PARTICLES_PER_BURST, type QualityTier } from "@/config/performance.config";
import type { ObjectPoolManager } from "@/core/effects/objectPoolManager";
import type { HangMotionFrame } from "@/core/effects/treeHangMotion";
import type { InteractionMode } from "@/core/interaction";
import type { RitualEvent, SavedRelease } from "@/core/ritual/ritualStateMachine";
import { skySlots } from "@/core/world/constellationSky";
import type { SkyGhost } from "@/core/world/skySend";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import type { NewYearSendGhostHandle } from "./NewYearSendGhost";
import { NewYearStarFlight, type NewYearStarFlightTick } from "./NewYearStarFlight";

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

const S = skySlots(NEW_YEAR_SKY);
const CFG = NEW_YEAR_STAR_MOTION;
const LOOK = NEW_YEAR_STAR_SPARKLE_LOOK;
const FLIGHT = CFG.flight.durationMs;
const MOVE = CFG.move.durationMs;
const SWING = CFG.swing.durationMs;
const A = S[2];
const B = S[9];

let NOW = 1000;
const section = () => document.querySelector("section")!;
const hooks = () => ({
  motion: section().dataset.starMotion,
  moves: section().dataset.starMoves,
  sparkles: section().dataset.starSparkles,
  trail: section().dataset.starTrail,
});
const ritual = () => useUIStore.getState().ritual;
const dispatch = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
const pools = () => created.pools[created.pools.length - 1];
const sparkleMesh = () => created.meshes.filter((m) => m.name === NEW_YEAR_STAR_SPARKLE_NAME).at(-1)!;

interface FakeHandle extends NewYearSendGhostHandle {
  setMotion: ReturnType<typeof vi.fn<(frame: Readonly<HangMotionFrame<SkyGhost>> | null) => void>>;
}
function fakeHandle(): FakeHandle {
  return {
    setMotion: vi.fn<(frame: Readonly<HangMotionFrame<SkyGhost>> | null) => void>(),
    pointInto: vi.fn((out: { x: number; y: number; z: number }) => {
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
  tickRef: RefObject<NewYearStarFlightTick | null>;
  tick: (at?: number) => boolean;
  rerender: (zoneCount: number, openZone?: number | null, mode?: InteractionMode | null) => void;
  unmount: () => void;
}

function mount(zoneCount = 6, mode: InteractionMode | null = "RITUAL_RELEASE"): Mounted {
  const handle = fakeHandle();
  const ghostRef = { current: handle } as RefObject<NewYearSendGhostHandle | null>;
  const tickRef = createRef<NewYearStarFlightTick | null>() as RefObject<NewYearStarFlightTick | null>;
  const sectionRef = createRef<HTMLElement>() as RefObject<HTMLElement | null>;
  const ui = (n: number, open: number | null, m: InteractionMode | null) => (
    <section ref={sectionRef}>
      <NewYearStarFlight mode={m} openZone={open} zoneCount={n} ghostRef={ghostRef} tickRef={tickRef} sectionRef={sectionRef} />
    </section>
  );
  const view = render(ui(zoneCount, zoneCount, mode));
  return {
    handle,
    tickRef,
    tick: (at) => {
      if (at !== undefined) NOW = at;
      let r = false;
      act(() => {
        r = tickRef.current!();
      });
      return r;
    },
    rerender: (n, open = n, m = mode) => view.rerender(ui(n, open, m)),
    unmount: () => view.unmount(),
  };
}

const saved = (coord: (typeof S)[number], zoneId = 6, attempt = ritual().attempt): SavedRelease => ({
  id: `own-${attempt}`,
  zoneId,
  coord: { ...coord },
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
function startAndLand(landing = A): number {
  const attempt = ritual().attempt + 1;
  dispatch({ type: "RELEASE_STARTED", attempt, origin: { kind: "send", candidate: landing } });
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

describe("NewYearStarFlight (MFW-142)", () => {
  it("SFL8 flight with a trail burst → arrival touch down + sparkle + twinkle → rest settles the saved ritual", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    expect(ritual().touchedDown).toBe(false);
    expect(lastMotion(h.handle)?.out).toBe(CFG.flight.outward);
    expect(hooks().motion).toBe("flight");
    h.tick(t0);
    expect(hooks().trail).toBe("1");
    expect(pools().activeCount("sparkle")).toBe(1);
    expect(h.tick(t0 + FLIGHT)).toBe(true);
    expect(ritual().touchedDown).toBe(true);
    expect(hooks()).toMatchObject({ motion: "swing", moves: "0", sparkles: "1" });
    dispatch({ type: "SAVED", attempt, saved: saved(A) });
    expect(ritual().phase).toBe("RELEASING");
    h.tick(t0 + FLIGHT + SWING);
    expect(hooks().motion).toBe("rest");
    expect(ritual().phase).toBe("RELEASED");
    expect(lastMotion(h.handle)).toBeNull();
    expect(h.tick(t0 + FLIGHT + SWING + LOOK.durationMs + 1)).toBe(false);
  });

  it("SFL9 (F) reduced motion: instant touch down and settle, never a motion frame, no trail, one static sparkle for the hold", () => {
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
    expect(hooks().trail).toBe("0");
    const first = Array.from(sparkleMesh().instanceMatrix.array);
    expect(sparkleMesh().visible).toBe(true);
    h.tick(t0 + LOOK.reducedMotionHoldMs - 1);
    expect(Array.from(sparkleMesh().instanceMatrix.array)).toEqual(first);
    expect(pools().activeCount("sparkle")).toBe(1);
    h.tick(t0 + LOOK.reducedMotionHoldMs);
    expect(sparkleMesh().visible).toBe(false);
    expect(hooks().trail).toBe("0");
    expect(h.handle.setMotion.mock.calls.every(([f]) => f === null)).toBe(true);
  });

  it("SFL10 a server move inside the zone after arrival bumps from the landing and sparkles again", () => {
    const h = mount();
    const t0 = NOW;
    const attempt = startAndLand(A);
    h.tick(t0 + FLIGHT);
    NOW = t0 + FLIGHT + 100;
    dispatch({ type: "SAVED", attempt, saved: { ...saved(B), movedByServer: true } });
    expect(hooks().motion).toBe("move");
    expect(hooks().moves).toBe("1");
    const f = lastMotion(h.handle)!;
    expect(f.from).toEqual({ zone: 6, slot: A });
    expect(f.blend).toBe(0);
    h.tick(NOW + MOVE);
    expect(hooks().sparkles).toBe("2");
    expect(hooks().motion).toBe("swing");
    h.tick(NOW + SWING);
    expect(ritual().phase).toBe("RELEASED");
  });

  it("SFL11 a server move to zone 7 moves the star once the sky shows 7 zones; RELEASED after the twinkle", () => {
    const h = mount(6);
    const t0 = NOW;
    const attempt = startAndLand(A);
    h.tick(t0 + FLIGHT);
    dispatch({ type: "SAVED", attempt, saved: { ...saved(A, 7), movedByServer: true } });
    expect(hooks().motion).toBe("swing");
    act(() => h.rerender(7, 7));
    expect(hooks().motion).toBe("move");
    expect(lastMotion(h.handle)!.from).toEqual({ zone: 6, slot: A });
    const t1 = NOW;
    h.tick(t1 + MOVE);
    h.tick(t1 + MOVE + SWING);
    expect(ritual().phase).toBe("RELEASED");
  });

  it("SFL12 no new effect object per send: 10 send cycles reuse the one mesh, pool manager, entries and frame", () => {
    const h = mount();
    const meshesBefore = created.meshes.length;
    expect(created.pools).toHaveLength(1);
    const pool = pools().sparkle;
    const entries = Array.from({ length: pool.capacity }, (_, i) => pool.entryAt(i));
    const states = entries.map((e) => e.state);
    for (let i = 0; i < 10; i++) {
      const t0 = NOW;
      const attempt = startAndLand(A);
      h.tick(t0);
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

  it("SFL13 (perf) a tier change disposes the old mesh once and sizes the new one; unmount disposes and clears the four hooks", () => {
    const h = mount();
    startAndLand(A);
    h.tick(NOW);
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
    expect(el.dataset.starMotion).toBeUndefined();
    expect(el.dataset.starMoves).toBeUndefined();
    expect(el.dataset.starSparkles).toBeUndefined();
    expect(el.dataset.starTrail).toBeUndefined();
  });

  it("SFL14 LOW tier: bursts alive never pass the cap across a whole flight ticked every 16 ms; the trail still drops", () => {
    useDeviceStore.setState({ qualityTier: "LOW" });
    const h = mount();
    const t0 = NOW;
    startAndLand(A);
    for (let t = t0; t <= t0 + FLIGHT + 32; t += 16) {
      h.tick(t);
      expect(pools().activeCount("sparkle")).toBeLessThanOrEqual(EFFECT_POOL_CAPS.LOW.sparkle);
    }
    expect(Number(hooks().trail)).toBeGreaterThanOrEqual(1);
  });
});
