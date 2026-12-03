import { cleanup, render } from "@testing-library/react";
import { OrthographicCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { WISH_BUBBLE_LIFT_WORLD } from "@/config/inspect.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { slotsOfBand } from "@/core/world/growingTree";
import { collectOrnamentInstances } from "@/core/world/treeOrnaments";
import { createOrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { PublicCreation } from "@/services/api/creationTypes";
import { loadOrnamentGlbFromDisk } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import { applyChristmasOrnaments, createChristmasOrnamentBatches, type ChristmasOrnamentBatches } from "./christmasOrnamentBatches";
import { OrnamentBubbleAnchor } from "./OrnamentBubbleAnchor";
import { projectOrnamentAnchor } from "./ornamentBubbleProjection";
import { locateOrnamentInstance } from "./ornamentInspect";

type FrameState = { camera: OrthographicCamera; size: { left: number; top: number; width: number; height: number } };
const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), frames: [] as ((state: unknown) => void)[] }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: (cb: (state: unknown) => void) => {
    r3f.frames.push(cb);
  },
}));

const TREE = CHRISTMAS_TREE;
const SIZE = { left: 0, top: 0, width: 390, height: 844 };
const ZOOM = 40;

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
/** One item per slot; `slotOf(i)` picks the slot of item i and `designOf(i)` its design. */
function band(b: number, slotOf: (i: number, n: number) => number, designOf: (i: number) => OrnamentDesignId): PublicCreation[] {
  const n = slotsOfBand(TREE, b).length;
  return Array.from({ length: n }, (_, i) => item(`b${b}-${i}`, b, slotOf(i, n), designOf(i)));
}

let batches: ChristmasOrnamentBatches;
let assets: ReturnType<typeof createOrnamentAssets>;
function apply(items: PublicCreation[]) {
  const plan = collectOrnamentInstances(TREE, [12], { 12: items });
  applyChristmasOrnaments(batches, assets, { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" });
}

/** An orthographic camera looking at the tree from +Z (the tree's mid height on the axis). */
function camera(offsetX = 0): OrthographicCamera {
  const c = new OrthographicCamera(-SIZE.width / 2, SIZE.width / 2, SIZE.height / 2, -SIZE.height / 2, 0.1, 500);
  c.zoom = ZOOM;
  c.position.set(offsetX, 10, 100);
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}

function expected(id: string, cam: OrthographicCamera) {
  const at = locateOrnamentInstance(batches.creationIds, id)!;
  const m = batches.meshes[at.design].instanceMatrix.array;
  const o = at.index * 16;
  return projectOrnamentAnchor(new Vector3(m[o + 12], m[o + 13], m[o + 14]), WISH_BUBBLE_LIFT_WORLD, cam, SIZE, { x: 0, y: 0 });
}

/** jsdom rounds the CSS numbers: compare the parsed translate3d px within 1e-2. */
function expectTransformAt(el: HTMLElement, want: { x: number; y: number }) {
  const m = /^translate3d\(([-\d.e]+)px, ([-\d.e]+)px, 0(px)?\)$/.exec(el.style.transform);
  expect(m, el.style.transform).not.toBeNull();
  expect(Number(m![1])).toBeCloseTo(want.x, 2);
  expect(Number(m![2])).toBeCloseTo(want.y, 2);
}

const frame = (state: FrameState) => r3f.frames[r3f.frames.length - 1](state);

beforeEach(() => {
  r3f.invalidate.mockClear();
  r3f.frames.length = 0;
  assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
  batches = createChristmasOrnamentBatches(assets);
  apply(band(12, (i) => i, (i) => ORNAMENT_DESIGN_IDS[i % 6]));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  batches.dispose();
  assets.dispose();
});

describe("OrnamentBubbleAnchor (MFW-112)", () => {
  it("BA1 the frame writes the projected, lifted instance translation and shows the bubble", () => {
    const el = document.createElement("div");
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={{ current: el }} />);
    const cam = camera();
    const want = expected("b12-7", cam);
    frame({ camera: cam, size: SIZE });
    expectTransformAt(el, want);
    expect(el.style.visibility).toBe("visible");
  });

  it("BA2 no bubble element: no throw, nothing written", () => {
    const ref = { current: null as HTMLDivElement | null };
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={ref} />);
    expect(() => frame({ camera: camera(), size: SIZE })).not.toThrow();
  });

  it("BA3 an id in no batch hides the bubble", () => {
    const el = document.createElement("div");
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="not-mounted" bubbleRef={{ current: el }} />);
    frame({ camera: camera(), size: SIZE });
    expect(el.style.visibility).toBe("hidden");
    expect(el.style.transform).toBe("");
  });

  it("BA4 a point outside the viewport hides the bubble", () => {
    const el = document.createElement("div");
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={{ current: el }} />);
    frame({ camera: camera(1000), size: SIZE });
    expect(el.style.visibility).toBe("hidden");
  });

  it("BA5 a re-applied plan that moves the id (other slot and design) moves the bubble on the next frame", () => {
    const el = document.createElement("div");
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={{ current: el }} />);
    const cam = camera();
    frame({ camera: cam, size: SIZE });
    const before = el.style.transform;
    const was = locateOrnamentInstance(batches.creationIds, "b12-7")!;
    apply(band(12, (i, n) => n - 1 - i, (i) => ORNAMENT_DESIGN_IDS[(i + 1) % 6]));
    const now = locateOrnamentInstance(batches.creationIds, "b12-7")!;
    expect(now.design).not.toBe(was.design);
    const want = expected("b12-7", cam);
    frame({ camera: cam, size: SIZE });
    expectTransformAt(el, want);
    expect(el.style.transform).not.toBe(before);
  });

  it("BA6 invalidates on mount and once more after an animation frame; the frame is cancelled on cleanup", () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      callbacks.push(cb);
      return 42;
    });
    const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const { unmount } = render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={{ current: null }} />);
    expect(r3f.invalidate).toHaveBeenCalledTimes(1);
    expect(callbacks).toHaveLength(1);
    callbacks[0](0);
    expect(r3f.invalidate).toHaveBeenCalledTimes(2);
    unmount();
    expect(cancel).toHaveBeenCalledWith(42);
  });

  it("BA7 one frame callback per mount", () => {
    render(<OrnamentBubbleAnchor batches={batches} bubbleId="b12-7" bubbleRef={{ current: null }} />);
    expect(r3f.frames).toHaveLength(1);
  });
});
