import { act, cleanup, render } from "@testing-library/react";
import { createRef, StrictMode, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_TWINKLE } from "@/config/events/newYear.stars.config";
import type { QualityTier } from "@/config/performance.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import type { InteractionMode } from "@/core/interaction";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { twinkleScale } from "@/core/world/skyStars";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { loadStarGlbFromDisk } from "../../../../tests/unit/fixtures/starGlbLoader";
import { STAR_LOD_USERDATA_KEY, type NewYearStarBatches, type NewYearStarsInput } from "./newYearStarBatches";
import { NewYearStars, type NewYearStarsTick } from "./NewYearStars";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

const idle = vi.hoisted(() => ({ useIdleRedraw: vi.fn<(intervalMs: number | null) => void>() }));
vi.mock("../idleRedraw", () => ({ useIdleRedraw: idle.useIdleRedraw }));

const created = vi.hoisted(() => ({
  batches: [] as NewYearStarBatches[],
  assets: [] as StarAssets[],
  applied: [] as NewYearStarsInput[],
}));
vi.mock("./newYearStarBatches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearStarBatches")>();
  return {
    ...actual,
    createNewYearStarBatches: (assets: StarAssets) => {
      const b = actual.createNewYearStarBatches(assets);
      created.batches.push(b);
      created.assets.push(assets);
      return b;
    },
    applyNewYearStars: (...args: Parameters<typeof actual.applyNewYearStars>) => {
      created.applied.push(args[2]);
      return actual.applyNewYearStars(...args);
    },
  };
});

const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);

function star(id: string, zone: number, slot: number, design: StarDesignId): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design },
    coord: { ...SLOTS[slot] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
/** One star per slot, designs cycling by slot. */
const fullZone = (z: number) => SLOTS.map((_, i) => star(`z${z}-${i}`, z, i, STAR_DESIGN_IDS[i % 3]));
const stream = (zones: number[]) => Object.fromEntries(zones.map((z) => [z, fullZone(z)]));
const setStreamed = (s: Record<number, readonly PublicCreation[]>) => act(() => useWorldStore.setState({ streamedZoneItems: s }));
const setTier = (qualityTier: QualityTier) => useDeviceStore.setState({ qualityTier });
const flush = () => act(async () => {});
const flushLoads = async () => {
  await flush();
  await flush();
};
const lastBatches = () => created.batches[created.batches.length - 1];
const lastApplied = () => created.applied[created.applied.length - 1];
const starZones = () => lastApplied().plan.zones.join(",");
const totalCount = (b: NewYearStarBatches) => STAR_DESIGN_IDS.reduce((sum, d) => sum + b.meshes[d].count, 0);
const primitives = (c: HTMLElement) => c.querySelectorAll("primitive").length;
const idleArgs = () => idle.useIdleRedraw.mock.calls.map(([ms]) => ms);
const lastIdle = () => idle.useIdleRedraw.mock.lastCall?.[0];
function diagonals(b: NewYearStarBatches): number[] {
  const out: number[] = [];
  for (const d of STAR_DESIGN_IDS) {
    const m = b.meshes[d].instanceMatrix.array;
    for (let i = 0; i < b.meshes[d].count; i++) out.push(m[i * 16], m[i * 16 + 5], m[i * 16 + 10]);
  }
  return out;
}
/** The same list for stars at rest: each has its own size (MFW-178; the sizes: newYearStarBatches.test.ts WSTB3). */
function restDiagonals(b: NewYearStarBatches): number[] {
  return STAR_DESIGN_IDS.flatMap((d) => Array.from(b.restScales[d].subarray(0, b.meshes[d].count)).flatMap((s) => [s, s, s]));
}

let loader: ReturnType<typeof vi.fn<StarDesignLoad>>;
let tickRef: RefObject<NewYearStarsTick | null>;

function view(props: { zoneCount?: number; zone?: number; mode?: InteractionMode | null; now?: () => number } = {}) {
  return (
    <NewYearStars
      zoneCount={props.zoneCount ?? 6}
      zone={props.zone ?? 6}
      mode={props.mode === undefined ? "WORLD_EXPLORE" : props.mode}
      tickRef={tickRef}
      loadDesign={loader}
      now={props.now}
    />
  );
}

beforeEach(() => {
  created.batches.length = 0;
  created.assets.length = 0;
  created.applied.length = 0;
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
  idle.useIdleRedraw.mockClear();
  loader = vi.fn<StarDesignLoad>(loadStarGlbFromDisk);
  tickRef = createRef<NewYearStarsTick | null>() as RefObject<NewYearStarsTick | null>;
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH" }, true);
});
afterEach(() => cleanup());

describe("NewYearStars (MFW-138)", () => {
  it("WSTN1 HIGH, zone 6 of 6: three batches over zones 6, 5, 4 at the medium LOD", async () => {
    setStreamed(stream([4, 5, 6]));
    const { container } = render(view());
    await flushLoads();
    expect(starZones()).toBe("6,5,4");
    expect(primitives(container)).toBe(3);
    expect(container.querySelector('group[name="new-year-stars"]')).not.toBeNull();
    const b = lastBatches();
    expect(totalCount(b)).toBe(168);
    for (const d of STAR_DESIGN_IDS) expect(b.meshes[d].userData[STAR_LOD_USERDATA_KEY]).toBe("medium");
    expect(created.batches).toHaveLength(1);
    expect(r3f.invalidate).toHaveBeenCalled();
  });

  it("WSTN2 loads only the classic glb, only when present and only once profiled", async () => {
    const a = render(view());
    await flushLoads();
    expect(primitives(a.container)).toBe(0);
    expect(loader).not.toHaveBeenCalled();
    a.unmount();

    setStreamed({ 6: [star("s0", 6, 0, "star_sparkle_01"), star("s1", 6, 1, "star_sparkle_01")] });
    const b = render(view());
    await flushLoads();
    expect(primitives(b.container)).toBe(1);
    expect(loader).not.toHaveBeenCalled();
    b.unmount();

    setStreamed({ 6: [star("c0", 6, 0, "star_classic_01")] });
    const c = render(view());
    await flushLoads();
    expect(primitives(c.container)).toBe(1);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader).toHaveBeenCalledWith("star_classic_01", "medium");
    c.unmount();

    loader.mockClear();
    useDeviceStore.setState({ profiled: false });
    const d = render(view());
    await flushLoads();
    expect(primitives(d.container)).toBe(1);
    expect(loader).not.toHaveBeenCalled();
  });

  it("WSTN3 every star sits at skyCoordToWorld(coord, zone, N); N 6 → 7 moves zone 6 up one row", async () => {
    useDeviceStore.setState({ reducedMotion: true }); // the rest pose only
    setStreamed(stream([4, 5, 6]));
    const slotOf = new Map(fullZone(6).map((x, i) => [x.id, SLOTS[i]]));
    const { rerender } = render(view());
    await flushLoads();
    const b = lastBatches();
    const before = new Map<string, [number, number, number]>();
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d].instanceMatrix.array;
      b.creationIds[d].forEach((id, i) => {
        const slot = slotOf.get(id);
        if (!slot) return;
        const w = skyCoordToWorld(SKY, slot, 6, 6);
        expect(m[i * 16 + 12]).toBeCloseTo(w.x, 5);
        expect(m[i * 16 + 13]).toBeCloseTo(w.y, 5);
        expect(m[i * 16 + 14]).toBeCloseTo(w.z, 5);
        before.set(id, [m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]);
      });
    }
    expect(before.size).toBe(56);
    rerender(view({ zoneCount: 7, zone: 6 }));
    expect(lastApplied().zoneCount).toBe(7);
    let seen = 0;
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d].instanceMatrix.array;
      b.creationIds[d].forEach((id, i) => {
        const prev = before.get(id);
        if (!prev) return;
        seen += 1;
        expect(m[i * 16 + 12]).toBe(prev[0]);
        expect(m[i * 16 + 14]).toBe(prev[2]);
        expect(Math.abs(m[i * 16 + 13] - (prev[1] + 5.625))).toBeLessThan(1e-5);
      });
    }
    expect(seen).toBe(56);
    expect(created.batches).toHaveLength(1);
  });

  it("WSTN4 LOW: only zone 6, low LOD, no twinkle tick, no idle redraw, rest scale", async () => {
    setTier("LOW");
    setStreamed(stream([4, 5, 6]));
    render(view());
    await flushLoads();
    expect(starZones()).toBe("6");
    const b = lastBatches();
    expect(totalCount(b)).toBe(56);
    for (const d of STAR_DESIGN_IDS) expect(b.meshes[d].userData[STAR_LOD_USERDATA_KEY]).toBe("low");
    expect(tickRef.current).toBeNull();
    expect(idleArgs().length).toBeGreaterThan(0);
    expect(idleArgs().every((ms) => ms === null)).toBe(true);
    expect(diagonals(b)).toEqual(restDiagonals(b));
    expect(loader.mock.calls.every(([, lod]) => lod === "low")).toBe(true);
  });

  it("WSTN5 HIGH under reduced motion: no tick, no idle redraw, rest scale, the same markup", async () => {
    setStreamed(stream([5, 6]));
    const full = render(view());
    await flushLoads();
    const html = full.container.innerHTML;
    full.unmount();
    idle.useIdleRedraw.mockClear();
    useDeviceStore.setState({ reducedMotion: true });
    const reduced = render(view());
    await flushLoads();
    expect(tickRef.current).toBeNull();
    expect(idleArgs().every((ms) => ms === null)).toBe(true);
    expect(diagonals(lastBatches())).toEqual(restDiagonals(lastBatches()));
    expect(reduced.container.innerHTML).toBe(html);
  });

  it("WSTN6 HIGH WORLD_EXPLORE twinkles through the tick (idle 50); CUSTOMIZE keeps the tick, no idle; MEDIUM idles at 67", async () => {
    setStreamed(stream([6]));
    const now = () => 1150;
    const { rerender } = render(view({ now }));
    await flushLoads();
    expect(lastIdle()).toBe(50);
    expect(tickRef.current).not.toBeNull();
    const b = lastBatches();
    const classic = b.meshes.star_classic_01;
    const rest = b.restScales.star_classic_01[0];
    expect(rest).toBeGreaterThanOrEqual(Math.fround(0.140625 * 0.8));
    expect(rest).toBeLessThanOrEqual(Math.fround(0.140625 * 1.25));
    expect(classic.instanceMatrix.array[0]).toBe(rest);
    expect(tickRef.current!()).toBe(false);
    expect(classic.instanceMatrix.array[0]).toBe(Math.fround(rest * twinkleScale(1150, b.phases.star_classic_01[0], STAR_TWINKLE)));
    expect(classic.instanceMatrix.array[0]).not.toBe(rest);

    rerender(view({ now, mode: "CUSTOMIZE" }));
    expect(tickRef.current).not.toBeNull();
    expect(lastIdle()).toBeNull();

    act(() => setTier("MEDIUM"));
    rerender(view({ now }));
    expect(lastIdle()).toBe(67);
  });

  it("WSTN7 reduced motion switched on at runtime clears the tick and restores the rest scale; off again sets it", async () => {
    setStreamed(stream([6]));
    render(view({ now: () => 1150 }));
    await flushLoads();
    tickRef.current!();
    expect(diagonals(lastBatches())).not.toEqual(restDiagonals(lastBatches()));
    act(() => useDeviceStore.setState({ reducedMotion: true }));
    expect(tickRef.current).toBeNull();
    expect(diagonals(lastBatches())).toEqual(restDiagonals(lastBatches()));
    act(() => useDeviceStore.setState({ reducedMotion: false }));
    expect(tickRef.current).not.toBeNull();
  });

  it("WSTN8 a zone leaving the window leaves the shared batches; nothing is allocated per zone", async () => {
    setStreamed(stream([1, 2, 3, 4, 5, 6]));
    const { rerender } = render(view());
    await flushLoads();
    expect(totalCount(lastBatches())).toBe(168);
    rerender(view({ zone: 3 }));
    expect(starZones()).toBe("3,2,4,1,5");
    const b = lastBatches();
    expect(totalCount(b)).toBe(280);
    for (const d of STAR_DESIGN_IDS) expect(b.creationIds[d].some((id) => id.startsWith("z6-"))).toBe(false);
    const withoutThree = stream([1, 2, 4, 5, 6]);
    setStreamed(withoutThree);
    expect(totalCount(b)).toBe(224);
    for (const d of STAR_DESIGN_IDS) expect(b.creationIds[d].some((id) => id.startsWith("z3-"))).toBe(false);
    expect(created.batches).toHaveLength(1);
  });

  it("WSTN9 unmount disposes the three meshes and the design material once and clears the tick", async () => {
    setStreamed(stream([6]));
    const { unmount } = render(view());
    await flushLoads();
    expect(tickRef.current).not.toBeNull();
    const b = lastBatches();
    const counts = STAR_DESIGN_IDS.map(() => 0);
    STAR_DESIGN_IDS.forEach((d, i) => b.meshes[d].addEventListener("dispose", () => (counts[i] += 1)));
    let material = 0;
    created.assets[created.assets.length - 1].designMaterial.addEventListener("dispose", () => (material += 1));
    unmount();
    expect(counts).toEqual([1, 1, 1]);
    expect(material).toBe(1);
    expect(tickRef.current).toBeNull();
  });

  it("WSTN10 StrictMode: the kept batch set holds the stars and the real unmount disposes it", async () => {
    setStreamed(stream([5, 6]));
    const { unmount } = render(
      <StrictMode>
        {view()}
      </StrictMode>,
    );
    await flushLoads();
    const kept = created.batches.filter((b) => totalCount(b) > 0);
    expect(kept.length).toBeGreaterThanOrEqual(1);
    const set = kept[kept.length - 1];
    expect(totalCount(set)).toBe(112);
    expect(set.meshes.star_classic_01.userData.starSource).toBe("body");
    const counts = STAR_DESIGN_IDS.map(() => 0);
    STAR_DESIGN_IDS.forEach((d, i) => set.meshes[d].addEventListener("dispose", () => (counts[i] += 1)));
    unmount();
    for (const c of counts) expect(c).toBeGreaterThanOrEqual(1);
  });

  it("WSTN11 registers no frame callback", async () => {
    setStreamed(stream([4, 5, 6]));
    const { rerender } = render(view());
    await flushLoads();
    rerender(view({ mode: "CUSTOMIZE" }));
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });
});
