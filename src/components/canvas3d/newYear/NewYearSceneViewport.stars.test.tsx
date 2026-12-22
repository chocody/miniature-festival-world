import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import type { InteractionMode } from "@/core/interaction";
import { skySlots } from "@/core/world/constellationSky";
import { skyStarSize } from "@/core/world/skyStars";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import type { NewYearStarBatches, NewYearStarsInput } from "./newYearStarBatches";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

/* MFW-138: the viewport mounts the wish stars in every mode and runs their twinkle from SkyCameraRig's one frame loop. */

type FrameCallback = (state: { invalidate: () => void; camera: OrthographicCamera; size: { width: number; height: number } }, delta: number) => void;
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
const lastApplied = () => created.applied[created.applied.length - 1];
const lastBatches = () => created.batches[created.batches.length - 1];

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

describe("NewYearSceneViewport wish stars (MFW-138)", () => {
  it("WSTV1 HIGH, zone 3 of 6: the stars cover zones 3, 2, 4, 1, 5 in every mode", async () => {
    useWorldStore.setState({
      zoneCount: 6,
      currentZoneId: 3,
      streamedZoneItems: Object.fromEntries([1, 2, 3, 4, 5].map((z) => [z, fullZone(z)])),
    });
    for (const mode of ["WORLD_EXPLORE", "CUSTOMIZE", "RITUAL_RELEASE"] as InteractionMode[]) {
      const { unmount } = render(<NewYearSceneViewport mode={mode} />);
      await flush();
      expect(lastApplied().plan.zones.join(","), mode).toBe("3,2,4,1,5");
      expect(lastApplied().plan.total, mode).toBe(280);
      unmount();
    }
  });

  it.each([
    [false, "twinkles"],
    [true, "stays at rest"],
  ] as const)("WSTV2 one frame loop; its callback runs the star tick (reduced motion %s: %s)", async (reducedMotion, label) => {
    useDeviceStore.setState({ reducedMotion });
    useWorldStore.setState({ zoneCount: 6, currentZoneId: 6, streamedZoneItems: { 6: fullZone(6) } });
    const { rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    r3f.useFrame.mockClear();
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(r3f.useFrame).toHaveBeenCalledTimes(1);
    const b = lastBatches();
    const classic = b.meshes.star_classic_01;
    expect(classic.count).toBeGreaterThan(0);
    const rest = b.restScales.star_classic_01[0];
    expect(rest).toBe(Math.fround(0.140625 * skyStarSize(NEW_YEAR_SKY, 6, SLOTS[STAR_DESIGN_IDS.indexOf("star_classic_01")])));
    expect(classic.instanceMatrix.array[0]).toBe(rest);
    vi.spyOn(Date, "now").mockReturnValue(1150);
    const callback = r3f.useFrame.mock.lastCall![0];
    act(() => callback({ invalidate: vi.fn(), camera: r3f.camera!, size: { width: 390, height: 844 } }, 0.016));
    if (reducedMotion) expect(classic.instanceMatrix.array[0], label).toBe(rest);
    else expect(classic.instanceMatrix.array[0], label).not.toBe(rest);
  });
});
