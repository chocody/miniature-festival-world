import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { skyFindMyPose } from "@/core/camera/skyFindMy";
import { skySlots } from "@/core/world/constellationSky";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import type { NewYearStarBatches, NewYearStarsInput } from "./newYearStarBatches";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

/* MFW-144: Find My in the viewport: the pan to the star and its mark, both driven from SkyCameraRig's one frame loop. */

type FrameCallback = (state: { invalidate: () => void; camera: OrthographicCamera }, delta: number) => void;
const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, useFrame: vi.fn<(cb: FrameCallback) => void>() }));
vi.mock("@react-spring/three", () => {
  throw new Error("the New Year viewport must not use a spring");
});
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: {
    children?: React.ReactNode;
    camera: { zoom: number };
    orthographic?: boolean;
    shadows?: boolean;
    gl?: { antialias?: boolean };
    dpr: readonly [number, number];
    "aria-label"?: string;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      r3f.camera = camera;
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement(
      "div",
      {
        "data-testid": "r3f-canvas",
        "aria-label": props["aria-label"],
        "data-orthographic": String(props.orthographic),
        "data-shadows": String(props.shadows),
        "data-antialias": String(props.gl?.antialias),
        "data-dpr": props.dpr.join(","),
      },
      props.children,
    );
  }
  return {
    Canvas,
    useFrame: r3f.useFrame,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});

vi.mock("@/components/models/newYear/starDesignLoader", () => ({
  loadStarDesign: () => new Promise<never>(() => {}),
}));

const created = vi.hoisted(() => ({ batches: [] as NewYearStarBatches[], applied: [] as NewYearStarsInput[] }));
vi.mock("./newYearStarBatches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearStarBatches")>();
  return {
    ...actual,
    createNewYearStarBatches: (...args: Parameters<typeof actual.createNewYearStarBatches>) => {
      const b = actual.createNewYearStarBatches(...args);
      created.batches.push(b);
      return b;
    },
    applyNewYearStars: (...args: Parameters<typeof actual.applyNewYearStars>) => {
      created.applied.push(args[2]);
      return actual.applyNewYearStars(...args);
    },
  };
});

const SLOTS = skySlots(NEW_YEAR_SKY);
const REST = 0.3125;
const MARKED = Math.fround(REST * 1.2);
const N = 6;
const POSE = skyFindMyPose(NEW_YEAR_SKY_RIG_METRICS, NEW_YEAR_SKY, N, 2, SLOTS[32]);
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
const flush = () => act(async () => {});
const lastBatches = () => created.batches[created.batches.length - 1];
const ID = "z2-32";

function locate(b: NewYearStarBatches, id: string): { d: StarDesignId; i: number } {
  for (const d of STAR_DESIGN_IDS) {
    const i = b.creationIds[d].indexOf(id);
    if (i >= 0) return { d, i };
  }
  throw new Error(`star ${id} is not drawn`);
}
const diag = (b: NewYearStarBatches, id: string) => {
  const { d, i } = locate(b, id);
  return (b.meshes[d].instanceMatrix.array as Float32Array)[i * 16];
};
const frameOnce = (dt = 0.016) => {
  const callback = r3f.useFrame.mock.lastCall![0];
  const camera = r3f.camera!;
  act(() => callback({ invalidate: vi.fn(), camera }, dt));
};
const bump = () => act(() => useWorldStore.setState((s) => ({ focusedCreationId: ID, focusRequestId: s.focusRequestId + 1 })));
async function mountAtZone2(reducedMotion: boolean) {
  useDeviceStore.setState({ reducedMotion });
  useWorldStore.setState({ zoneCount: N, currentZoneId: 2, streamedZoneItems: { 2: fullZone(2) } });
  render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
  await flush();
  frameOnce();
}

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  created.batches.length = 0;
  created.applied.length = 0;
  r3f.camera = null;
  r3f.useFrame.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("NewYearSceneViewport Find My (MFW-144)", () => {
  it("VFY1 reduced motion: a bump and one frame put the camera on the star and the star at the steady mark", async () => {
    await mountAtZone2(true);
    expect(r3f.camera!.position.x).toBe(0);
    bump();
    frameOnce();
    expect(r3f.camera!.position.x).toBe(POSE.panX);
    const b = lastBatches();
    expect(diag(b, ID)).toBe(MARKED);
    expect(diag(b, "z2-33")).toBe(REST);
  });

  it("VFY2 default motion: frames to rest end exactly on the star and the mark settles at the steady size", async () => {
    let t = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => t);
    await mountAtZone2(false);
    bump();
    let frames = 0;
    while (r3f.camera!.position.x !== POSE.panX && frames++ < 5000) {
      t += 16;
      frameOnce();
    }
    expect(frames).toBeLessThan(5000);
    expect(r3f.camera!.position.x).toBe(POSE.panX);
    for (let k = 0; k < 60; k++) {
      t += 16;
      frameOnce();
    }
    expect(diag(lastBatches(), ID)).toBe(MARKED);
  });

  it("VFY3 HIGH with the twinkle on: after any frame the marked star holds the mark while the others twinkle", async () => {
    let t = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => t);
    vi.spyOn(Date, "now").mockReturnValue(1150);
    await mountAtZone2(false);
    bump();
    for (let k = 0; k < 40; k++) {
      t += 16;
      frameOnce();
      expect(diag(lastBatches(), ID), `frame ${k}`).toBe(MARKED);
    }
    const others = SLOTS.map((_, i) => `z2-${i}`).filter((id) => id !== ID).map((id) => diag(lastBatches(), id));
    expect(others.some((s) => s !== REST)).toBe(true);
  });
});
