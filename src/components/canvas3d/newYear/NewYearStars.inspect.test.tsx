import { act, cleanup, render } from "@testing-library/react";
import { OrthographicCamera } from "three";
import { createRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY, SKY_STAR_HIT_RADIUS } from "@/config/events/newYear.sky.config";
import { SKY_STAR_WORLD_SCALE } from "@/config/events/newYear.stars.config";
import type { QualityTier } from "@/config/performance.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { skySlots } from "@/core/world/constellationSky";
import { skyStarTapRect } from "@/core/world/skyStarInspect";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { loadStarGlbFromDisk } from "../../../../tests/unit/fixtures/starGlbLoader";
import type { NewYearStarBatches } from "./newYearStarBatches";
import { NewYearStars, type NewYearStarsTick } from "./NewYearStars";
import { NEW_YEAR_STAR_TAP_PLANE_NAME, type NewYearStarInspectProps } from "./starInspect";

const SIZE = { left: 0, top: 0, width: 390, height: 844 };
const cam = new OrthographicCamera(-195, 195, 422, -422, 0.1, 500);
cam.zoom = 40;
cam.position.set(0, 3, 10);
cam.updateProjectionMatrix();
cam.updateMatrixWorld();

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn(), state: {} as Record<string, unknown> }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: Record<string, unknown>) => unknown) => selector(r3f.state),
  useFrame: r3f.useFrame,
}));
vi.mock("../idleRedraw", () => ({ useIdleRedraw: () => {} }));

const created = vi.hoisted(() => ({ batches: [] as NewYearStarBatches[] }));
vi.mock("./newYearStarBatches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearStarBatches")>();
  return {
    ...actual,
    createNewYearStarBatches: (assets: Parameters<typeof actual.createNewYearStarBatches>[0]) => {
      const b = actual.createNewYearStarBatches(assets);
      created.batches.push(b);
      return b;
    },
  };
});

const SLOTS = skySlots(NEW_YEAR_SKY);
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
const fullZone = (z: number) => SLOTS.map((_, i) => star(`z${z}-${i}`, z, i, STAR_DESIGN_IDS[i % 3]));
const setStreamed = (zones: number[]) =>
  act(() => useWorldStore.setState({ streamedZoneItems: Object.fromEntries(zones.map((z) => [z, fullZone(z)])) }));
const flush = () => act(async () => {});
const ID = "z6-27";

let loader: ReturnType<typeof vi.fn<StarDesignLoad>>;
let tickRef: RefObject<NewYearStarsTick | null>;
let bubbleRef: RefObject<HTMLDivElement | null>;

function view(inspect: NewYearStarInspectProps | undefined) {
  return <NewYearStars zoneCount={6} zone={6} mode="WORLD_EXPLORE" tickRef={tickRef} loadDesign={loader} inspect={inspect} />;
}
const props = (bubbleId: string | null): NewYearStarInspectProps => ({ onStarTapped: vi.fn(), bubbleId, bubbleRef });
const planes = (c: HTMLElement) => c.querySelectorAll(`mesh[name="${NEW_YEAR_STAR_TAP_PLANE_NAME}"]`);
const setTier = (qualityTier: QualityTier, reducedMotion = false) => useDeviceStore.setState({ qualityTier, reducedMotion });

beforeEach(() => {
  created.batches.length = 0;
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
  r3f.state = { invalidate: r3f.invalidate, get: () => ({ camera: cam, size: SIZE }) };
  loader = vi.fn<StarDesignLoad>(loadStarGlbFromDisk);
  tickRef = createRef<NewYearStarsTick | null>() as RefObject<NewYearStarsTick | null>;
  bubbleRef = createRef<HTMLDivElement | null>() as RefObject<HTMLDivElement | null>;
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH" }, true);
});
afterEach(() => cleanup());

describe("NewYearStars inspect (MFW-145)", () => {
  it("NI1 the tap plane exists only with inspect and stars", async () => {
    setStreamed([4, 5, 6]);
    const a = render(view(undefined));
    await flush();
    expect(planes(a.container)).toHaveLength(0);
    a.unmount();
    const b = render(view(props(null)));
    await flush();
    expect(planes(b.container)).toHaveLength(1);
    b.unmount();
    setStreamed([]);
    const c = render(view(props(null)));
    await flush();
    expect(planes(c.container)).toHaveLength(0);
  });

  it("NI2 the plane position and scale are the tap rectangle of the plan's zones", async () => {
    setStreamed([4, 5, 6]);
    const { container } = render(view(props(null)));
    await flush();
    const rect = skyStarTapRect(NEW_YEAR_SKY, 6, [6, 5, 4], SKY_STAR_HIT_RADIUS)!;
    const plane = planes(container)[0];
    expect(plane.getAttribute("position")).toBe(`${rect.x},${rect.y},${rect.z}`);
    expect(plane.getAttribute("scale")).toBe(`${rect.width},${rect.height},1`);
  });

  it("NI3 LOW: the stars tick follows bubbleId (null → none; id → transform and true, then false; null → none)", async () => {
    setTier("LOW");
    setStreamed([4, 5, 6]);
    const el = document.createElement("div");
    (bubbleRef as { current: HTMLDivElement | null }).current = el;
    const { rerender } = render(view(props(null)));
    await flush();
    expect(tickRef.current).toBeNull();
    rerender(view(props(ID)));
    await flush();
    expect(tickRef.current).not.toBeNull();
    expect(tickRef.current!()).toBe(true);
    expect(el.style.transform).toMatch(/^translate3d\(/);
    expect(tickRef.current!()).toBe(false);
    rerender(view(props(null)));
    await flush();
    expect(tickRef.current).toBeNull();
  });

  it("NI4 HIGH under reduced motion: the tick positions the bubble and every scale diagonal stays at rest", async () => {
    setTier("HIGH", true);
    setStreamed([4, 5, 6]);
    const el = document.createElement("div");
    (bubbleRef as { current: HTMLDivElement | null }).current = el;
    render(view(props(ID)));
    await flush();
    expect(tickRef.current).not.toBeNull();
    expect(tickRef.current!()).toBe(true);
    expect(el.style.transform).toMatch(/^translate3d\(/);
    const b = created.batches[created.batches.length - 1];
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d].instanceMatrix.array;
      for (let i = 0; i < b.meshes[d].count; i++) {
        for (const k of [0, 5, 10]) expect(m[i * 16 + k]).toBeCloseTo(SKY_STAR_WORLD_SCALE, 6);
      }
    }
  });

  it("NI5 changing bubbleId invalidates synchronously", async () => {
    setStreamed([6]);
    const { rerender } = render(view(props(null)));
    await flush();
    r3f.invalidate.mockClear();
    rerender(view(props(ID)));
    expect(r3f.invalidate).toHaveBeenCalled();
  });

  it("NI6 unmount disposes the plane assets once", async () => {
    setStreamed([6]);
    const spyG = vi.spyOn((await import("three")).PlaneGeometry.prototype, "dispose");
    const spyM = vi.spyOn((await import("three")).MeshBasicMaterial.prototype, "dispose");
    const { unmount } = render(view(props(null)));
    await flush();
    spyG.mockClear();
    spyM.mockClear();
    unmount();
    expect(spyG).toHaveBeenCalledTimes(1);
    expect(spyM).toHaveBeenCalledTimes(1);
  });

  it("NI7 no useFrame; the stars group keeps an identity transform", async () => {
    setStreamed([4, 5, 6]);
    const { container } = render(view(props(ID)));
    await flush();
    expect(r3f.useFrame).not.toHaveBeenCalled();
    const group = container.querySelector('group[name="new-year-stars"]')!;
    for (const a of ["position", "rotation", "scale"]) expect(group.hasAttribute(a)).toBe(false);
  });
});
