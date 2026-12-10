import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { QualityTier } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { GIMMICK_BOUNCE, KRATHONG_MARK_CUE } from "@/config/gimmicks.config";
import { slotsOfBand, treeCoordToWorld } from "@/core/world/growingTree";
import { growingTreeLayout, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import type { OrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { loadOrnamentGlbFromDisk, readOrnamentGlb } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import { ORNAMENT_SOURCE_USERDATA_KEY, type ChristmasOrnamentBatches, type ChristmasOrnamentsInput } from "./christmasOrnamentBatches";
import { ChristmasOrnaments } from "./ChristmasOrnaments";
import type { OrnamentFrameTick } from "./ornamentMark";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

const created = vi.hoisted(() => ({
  batches: [] as ChristmasOrnamentBatches[],
  assets: [] as OrnamentAssets[],
  applied: [] as ChristmasOrnamentsInput[],
}));
vi.mock("./christmasOrnamentBatches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasOrnamentBatches")>();
  return {
    ...actual,
    createChristmasOrnamentBatches: (assets: OrnamentAssets) => {
      const b = actual.createChristmasOrnamentBatches(assets);
      created.batches.push(b);
      created.assets.push(assets);
      return b;
    },
    applyChristmasOrnaments: (...args: Parameters<typeof actual.applyChristmasOrnaments>) => {
      created.applied.push(args[2]);
      return actual.applyChristmasOrnaments(...args);
    },
  };
});

const inspectSpy = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./ornamentInspect", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ornamentInspect")>();
  return {
    ...actual,
    createOrnamentClickHandlers: (...args: Parameters<typeof actual.createOrnamentClickHandlers>) => {
      inspectSpy.calls += 1;
      return actual.createOrnamentClickHandlers(...args);
    },
  };
});

const TREE = CHRISTMAS_TREE;
const layoutOf = (n: number, b: number): GrowingTreeLayout =>
  growingTreeLayout(TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);

function item(id: string, band: number, slot: number, design: OrnamentDesignId): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId: band,
    appearance: { design },
    coord: { ...slotsOfBand(TREE, band)[slot] },
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}
/** One item per slot, designs cycling. */
const fullBand = (b: number) => slotsOfBand(TREE, b).map((_, i) => item(`b${b}-${i}`, b, i, ORNAMENT_DESIGN_IDS[i % 6]));
function stream(bands: number[]): Record<number, readonly PublicCreation[]> {
  return Object.fromEntries(bands.map((b) => [b, fullBand(b)]));
}
const setStreamed = (s: Record<number, readonly PublicCreation[]>) => useWorldStore.setState({ streamedZoneItems: s });
const setTier = (qualityTier: QualityTier) => useDeviceStore.setState({ qualityTier });
const flush = () => act(async () => {});
const flushLoads = async () => {
  await flush();
  await flush();
};
const lastBatches = () => created.batches[created.batches.length - 1];
const lastApplied = () => created.applied[created.applied.length - 1];
const totalCount = (b: ChristmasOrnamentBatches) => ORNAMENT_DESIGN_IDS.reduce((sum, d) => sum + b.meshes[d].count, 0);
const primitives = (c: HTMLElement) => c.querySelectorAll("primitive").length;

let loader: ReturnType<typeof vi.fn<OrnamentDesignLoad>>;

beforeEach(() => {
  created.batches.length = 0;
  created.assets.length = 0;
  created.applied.length = 0;
  r3f.invalidate.mockClear();
  r3f.useFrame.mockReset(); // CO-I3 installs an implementation
  inspectSpy.calls = 0;
  loader = vi.fn<OrnamentDesignLoad>(loadOrnamentGlbFromDisk);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true }, true);
});
afterEach(() => cleanup());

describe("ChristmasOrnaments (MFW-104)", () => {
  it("CO1 HIGH, band 12 of 12: six batches over bands 12, 11, 10", async () => {
    setTier("HIGH");
    setStreamed(stream([8, 9, 10, 11, 12]));
    const { container } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(primitives(container)).toBe(6);
    expect(lastApplied().plan.bands).toEqual([12, 11, 10]);
    expect(totalCount(lastBatches())).toBe(234);
    expect(created.batches).toHaveLength(1);
    expect(r3f.invalidate).toHaveBeenCalled();
  });

  it("CO2 empty store renders no batch and loads nothing; one design → one batch, one load", async () => {
    setTier("HIGH");
    const { container, unmount } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(primitives(container)).toBe(0);
    expect(loader).not.toHaveBeenCalled();
    unmount();
    setStreamed({ 12: [item("x0", 12, 0, "ball_01"), item("x1", 12, 1, "ball_01")] });
    const again = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(primitives(again.container)).toBe(1);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader).toHaveBeenCalledWith("ball_01", "medium");
  });

  it("CO3 every instance hangs at treeCoordToWorld(coord, N); N 12 → 13 moves only Y", async () => {
    setTier("HIGH");
    setStreamed(stream([8, 9, 10, 11, 12]));
    const slotOf = new Map(fullBand(12).map((x, i) => [x.id, slotsOfBand(TREE, 12)[i]]));
    const { rerender } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    const b = lastBatches();
    const snapshot = new Map<string, Float32Array>();
    const check = (n: number) => {
      for (const d of ORNAMENT_DESIGN_IDS) {
        const mesh = b.meshes[d];
        expect(mesh.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("glb");
        const hook = readOrnamentGlb(d, "medium").hook!;
        const m = mesh.instanceMatrix.array;
        b.creationIds[d].forEach((id, i) => {
          const slot = slotOf.get(id);
          if (!slot) return; // not band 12
          const o = i * 16;
          const got = {
            x: m[o] * hook.x + m[o + 4] * hook.y + m[o + 8] * hook.z + m[o + 12],
            y: m[o + 1] * hook.x + m[o + 5] * hook.y + m[o + 9] * hook.z + m[o + 13],
            z: m[o + 2] * hook.x + m[o + 6] * hook.y + m[o + 10] * hook.z + m[o + 14],
          };
          const want = treeCoordToWorld(TREE, slot, n);
          expect(Math.abs(got.x - want.x)).toBeLessThan(1e-5);
          expect(Math.abs(got.y - want.y)).toBeLessThan(1e-5);
          expect(Math.abs(got.z - want.z)).toBeLessThan(1e-5);
          const prev = snapshot.get(id);
          const now = Float32Array.from(m.slice(o, o + 16));
          if (prev) {
            for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 14]) expect(now[k]).toBe(prev[k]);
            expect(now[13]).not.toBe(prev[13]);
          }
          snapshot.set(id, now);
        });
      }
    };
    check(12);
    expect(snapshot.size).toBe(78);
    rerender(<ChristmasOrnaments layout={layoutOf(13, 12)} loadDesign={loader} />);
    expect(lastApplied().bandCount).toBe(13);
    check(13);
    expect(created.batches).toHaveLength(1);
  });

  it.each([
    ["HIGH", "medium"],
    ["MEDIUM", "medium"],
    ["LOW", "low"],
  ] as const)("CO4 %s loads only the %s LOD", async (tier, lod) => {
    setTier(tier);
    setStreamed(stream([10, 11, 12]));
    render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(loader).toHaveBeenCalledTimes(6);
    for (const [, l] of loader.mock.calls) expect(l).toBe(lod);
    expect(loader.mock.calls.some(([, l]) => l === "full")).toBe(false);
  });

  it("CO4b before profiling nothing loads and nothing is drawn (MFW-161: no fallback spheres meanwhile)", async () => {
    useDeviceStore.setState({ profiled: false });
    setStreamed(stream([10, 11, 12]));
    const { container } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(loader).not.toHaveBeenCalled();
    expect(primitives(container)).toBe(6);
    for (const d of ORNAMENT_DESIGN_IDS) {
      expect(lastBatches().meshes[d].userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("fallback");
      expect(lastBatches().meshes[d].visible).toBe(false);
    }
  });

  it("CO4c (MFW-161) loading: hidden; loaded: the model; failed: the fallback sphere shows", async () => {
    setStreamed(stream([10, 11, 12]));
    const settle = new Map<string, { resolve: () => void; reject: () => void }>();
    const deferred = vi.fn<OrnamentDesignLoad>(
      (design, lod) =>
        new Promise((resolve, reject) => {
          settle.set(design, {
            resolve: () => void loadOrnamentGlbFromDisk(design, lod).then(resolve),
            reject: () => reject(new Error("HTTP 404")),
          });
        }),
    );
    render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={deferred} />);
    await flushLoads();
    const meshes = lastBatches().meshes;
    for (const d of ORNAMENT_DESIGN_IDS) expect(meshes[d].visible).toBe(false);
    settle.get("ball_01")!.resolve();
    settle.get("bell_01")!.reject();
    await flushLoads();
    await flushLoads();
    expect(meshes.ball_01.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("glb");
    expect(meshes.ball_01.visible).toBe(true);
    expect(meshes.bell_01.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("fallback");
    expect(meshes.bell_01.visible).toBe(true);
    for (const d of ORNAMENT_DESIGN_IDS.filter((x) => x !== "ball_01" && x !== "bell_01")) expect(meshes[d].visible).toBe(false);
  });

  it("CO5 LOW hangs the current band only with the Lambert body; HIGH keeps the standard body; no ornament shadows", async () => {
    setTier("LOW");
    setStreamed(stream([8, 9, 10, 11, 12]));
    const { unmount } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(lastApplied().plan.bands).toEqual([12]);
    expect(lastApplied().lod).toBe("low");
    expect(lastApplied().bodyMaterial).toBe("lambert");
    expect(totalCount(lastBatches())).toBe(78);
    for (const d of ORNAMENT_DESIGN_IDS) expect(lastBatches().meshes[d].material).toBe(lastBatches().lambertBodyMaterial);
    unmount();
    setTier("HIGH");
    render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    expect(lastApplied().bodyMaterial).toBe("standard");
    const assets = created.assets[created.assets.length - 1];
    for (const d of ORNAMENT_DESIGN_IDS) {
      expect(lastBatches().meshes[d].material).toBe(assets.designMaterial);
      expect(lastBatches().meshes[d].castShadow).toBe(false);
      expect(lastBatches().meshes[d].receiveShadow).toBe(false);
    }
  });

  it("CO6 a band leaving the window drops its instances; a band leaving the store too; one batch set", async () => {
    setTier("LOW");
    setStreamed(stream([9, 10, 11, 12]));
    const { rerender } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    rerender(<ChristmasOrnaments layout={layoutOf(12, 10)} loadDesign={loader} />);
    const b = lastBatches();
    expect(lastApplied().plan.bands).toEqual([10]);
    const ids = ORNAMENT_DESIGN_IDS.flatMap((d) => b.creationIds[d]);
    expect(ids.some((id) => id.startsWith("b12-"))).toBe(false);
    expect(ids.every((id) => id.startsWith("b10-"))).toBe(true);
    expect(totalCount(b)).toBe(78);
    const next = { ...useWorldStore.getState().streamedZoneItems };
    delete next[10];
    act(() => setStreamed(next));
    expect(totalCount(b)).toBe(0);
    expect(ORNAMENT_DESIGN_IDS.flatMap((d) => b.creationIds[d])).toEqual([]);
    expect(created.batches).toHaveLength(1);
  });

  it("CO7 unmount disposes the six meshes and the design material once", async () => {
    setTier("HIGH");
    setStreamed(stream([12]));
    const { unmount } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
    await flushLoads();
    const b = lastBatches();
    const counts = ORNAMENT_DESIGN_IDS.map(() => 0);
    ORNAMENT_DESIGN_IDS.forEach((d, i) => b.meshes[d].addEventListener("dispose", () => (counts[i] += 1)));
    let material = 0;
    created.assets[created.assets.length - 1].designMaterial.addEventListener("dispose", () => (material += 1));
    unmount();
    expect(counts).toEqual([1, 1, 1, 1, 1, 1]);
    expect(material).toBe(1);
  });

  it("CO8 StrictMode: the kept batches show the loaded designs (no latch) and the real unmount disposes them", async () => {
    setTier("HIGH");
    setStreamed(stream([12]));
    const { unmount } = render(
      <StrictMode>
        <ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />
      </StrictMode>,
    );
    await flushLoads();
    const kept = created.batches.filter((b) => totalCount(b) > 0);
    expect(kept.length).toBeGreaterThanOrEqual(1);
    const set = kept[kept.length - 1];
    for (const d of ORNAMENT_DESIGN_IDS) {
      if (set.meshes[d].count > 0) expect(set.meshes[d].userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("glb");
    }
    expect(totalCount(set)).toBe(78);
    const counts = ORNAMENT_DESIGN_IDS.map(() => 0);
    ORNAMENT_DESIGN_IDS.forEach((d, i) => set.meshes[d].addEventListener("dispose", () => (counts[i] += 1)));
    unmount();
    for (const c of counts) expect(c).toBeGreaterThanOrEqual(1);
  });

  it("CO9 identical markup under reduced motion; no frame callback", async () => {
    setTier("HIGH");
    setStreamed(stream([11, 12]));
    const renderWith = async (reducedMotion: boolean) => {
      useDeviceStore.setState({ reducedMotion });
      const { container, unmount } = render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
      await flushLoads();
      const html = container.innerHTML;
      unmount();
      return html;
    };
    const reduced = await renderWith(true);
    const full = await renderWith(false);
    expect(reduced).toBe(full);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  describe("MFW-112 tap-to-inspect", () => {
    const onOrnamentTapped = () => {};
    const bubbleRef = { current: null };

    it("CO-I1 without inspect: no click handlers and no frame callback", async () => {
      setTier("HIGH");
      setStreamed(stream([12]));
      render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
      await flushLoads();
      expect(inspectSpy.calls).toBe(0);
      expect(r3f.useFrame).not.toHaveBeenCalled();
    });

    it("CO-I2 inspect without a bubble: handlers once per batch set (new prop objects reuse them), no frame callback", async () => {
      setTier("HIGH");
      setStreamed(stream([12]));
      const { rerender } = render(
        <ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} inspect={{ onOrnamentTapped, bubbleId: null, bubbleRef }} />,
      );
      await flushLoads();
      rerender(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} inspect={{ onOrnamentTapped, bubbleId: null, bubbleRef }} />);
      await flushLoads();
      expect(inspectSpy.calls).toBe(created.batches.length);
      expect(r3f.useFrame).not.toHaveBeenCalled();
    });

    it("CO-I3 with a bubble id one frame callback is registered (one mount)", async () => {
      setTier("HIGH");
      setStreamed(stream([12]));
      let mounts = 0;
      r3f.useFrame.mockImplementation(() => {
        useEffect(() => {
          mounts += 1;
        }, []);
      });
      render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} inspect={{ onOrnamentTapped, bubbleId: "b12-3", bubbleRef }} />);
      await flushLoads();
      expect(r3f.useFrame).toHaveBeenCalled();
      expect(mounts).toBe(1);
    });
  });

  describe("MFW-111 Find My mark", () => {
    const MARKED = "b12-0"; // ball_01, instance 0
    const SIBLING = "b12-6"; // ball_01, instance 1
    const colLen = (b: ChristmasOrnamentBatches, i: number) => {
      const a = b.meshes.ball_01.instanceMatrix.array;
      return Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2]);
    };
    const indexOf = (b: ChristmasOrnamentBatches, id: string) => b.creationIds.ball_01.indexOf(id);
    const ratio = (b: ChristmasOrnamentBatches) => colLen(b, indexOf(b, MARKED)) / colLen(b, indexOf(b, SIBLING));

    it("CO-F1 reduced motion: the registered tick writes the marked instance at 1.2x and returns false; others stay 1x", async () => {
      setTier("HIGH");
      useDeviceStore.setState({ reducedMotion: true });
      setStreamed(stream([12]));
      const tickRef: { current: OrnamentFrameTick | null } = { current: null };
      render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} mark={{ markedId: MARKED, requestId: 1, tickRef }} />);
      await flushLoads();
      expect(typeof tickRef.current).toBe("function");
      expect(tickRef.current!(performance.now(), false)).toBe(false);
      const b = lastBatches();
      expect(indexOf(b, MARKED)).toBe(0);
      expect(Math.abs(ratio(b) - KRATHONG_MARK_CUE.scale)).toBeLessThan(1e-6);
      for (const d of ORNAMENT_DESIGN_IDS) {
        const lens = b.creationIds[d].map((id, i) => (id === MARKED ? null : Math.hypot(...b.meshes[d].instanceMatrix.array.slice(i * 16, i * 16 + 3))));
        const unit = lens.find((x) => x !== null)!;
        for (const l of lens) if (l !== null) expect(Math.abs(l - unit)).toBeLessThan(1e-6);
      }
    });

    it("CO-F2 a new streamed band re-applies the mark; a new requestId with the same id restarts the bounce", async () => {
      setTier("HIGH");
      useDeviceStore.setState({ reducedMotion: true });
      setStreamed(stream([12]));
      const tickRef: { current: OrnamentFrameTick | null } = { current: null };
      const { rerender } = render(
        <ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} mark={{ markedId: MARKED, requestId: 1, tickRef }} />,
      );
      await flushLoads();
      tickRef.current!(performance.now(), false);
      act(() => setStreamed(stream([11, 12])));
      const b = lastBatches();
      tickRef.current!(performance.now(), false);
      expect(Math.abs(ratio(b) - KRATHONG_MARK_CUE.scale)).toBeLessThan(1e-6);

      act(() => useDeviceStore.setState({ reducedMotion: false }));
      // Let the first cue end, then a new request for the same id restarts it.
      tickRef.current!(performance.now() + GIMMICK_BOUNCE.durationMs * 10, false);
      rerender(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} mark={{ markedId: MARKED, requestId: 2, tickRef }} />);
      const now = performance.now();
      expect(tickRef.current!(now, false)).toBe(true);
      expect(Math.abs(ratio(b) - KRATHONG_MARK_CUE.scale)).toBeLessThan(1e-3); // the bounce has barely started
    });

    it("CO-F3 unmount clears tickRef; without the prop nothing registers; useFrame is never called", async () => {
      setTier("HIGH");
      setStreamed(stream([12]));
      const tickRef: { current: OrnamentFrameTick | null } = { current: null };
      const { unmount } = render(
        <ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} mark={{ markedId: MARKED, requestId: 1, tickRef }} />,
      );
      await flushLoads();
      expect(tickRef.current).not.toBeNull();
      unmount();
      expect(tickRef.current).toBeNull();
      const spare: { current: OrnamentFrameTick | null } = { current: null };
      render(<ChristmasOrnaments layout={layoutOf(12, 12)} loadDesign={loader} />);
      await flushLoads();
      expect(spare.current).toBeNull();
      expect(r3f.useFrame).not.toHaveBeenCalled();
    });
  });
});
