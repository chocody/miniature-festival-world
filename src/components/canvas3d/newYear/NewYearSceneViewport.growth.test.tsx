import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { NEW_YEAR_SKY, SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { skySlots } from "@/core/world/constellationSky";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NewYearSceneViewport } from "./NewYearSceneViewport";
import { NEW_YEAR_STARS_GROUP_NAME } from "./newYearStarBatches";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES, NEW_YEAR_SKY_RISE_GROUP_NAME } from "./newYearSceneNames";

/* MFW-143 (17.18): the viewport wires the sky rise: the group, the camera rule and the reduced-motion branch. */

type FrameCallback = (state: { invalidate: () => void; camera: OrthographicCamera; size: { width: number; height: number } }, delta: number) => void;
const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, useFrame: vi.fn<(cb: FrameCallback) => void>() }));
const zones = vi.hoisted(() => ({ setStreamRadius: vi.fn(), setCurrentStretch: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones }));
const rise = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@/core/camera/treeGrowth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/camera/treeGrowth")>();
  rise.start.mockImplementation(actual.startTreeRise);
  return { ...actual, startTreeRise: rise.start };
});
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

const P = SKY_ROW_PITCH;
const SLOTS = skySlots(NEW_YEAR_SKY);
const fullZone = (z: number): PublicCreation[] =>
  SLOTS.map((_, i) => ({
    id: `z${z}-${i}`,
    eventId: "new_year",
    zoneId: z,
    appearance: { design: STAR_DESIGN_IDS[i % 3] },
    coord: { ...SLOTS[i] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  }));
const flush = () => act(async () => {});
const frame = () => act(() => r3f.useFrame.mock.lastCall![0]({ invalidate: vi.fn(), camera: r3f.camera!, size: { width: 390, height: 844 } }, 0.016));
const setWorld = (zoneCount: number, currentZoneId: number) => act(() => useWorldStore.setState({ zoneCount, currentZoneId }));

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  r3f.camera = null;
  r3f.useFrame.mockReset();
  zones.setCurrentStretch.mockClear();
  rise.start.mockClear();
});
afterEach(cleanup);

describe("NewYearSceneViewport sky growth (MFW-143)", () => {
  it("NVG1 the wish stars are inside the rise group; the plaza fx are not", async () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3, streamedZoneItems: { 3: fullZone(3) } });
    const { container } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    const group = container.querySelector(`group[name="${NEW_YEAR_SKY_RISE_GROUP_NAME}"]`)!;
    expect(group).not.toBeNull();
    expect(group.querySelector(`group[name="${NEW_YEAR_STARS_GROUP_NAME}"]`)).not.toBeNull();
    expect(group.querySelector(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpads}"]`)).toBeNull();
  });

  it("NVG2 reduced motion, a viewer in zone 2: the camera rises one pitch, the store and the coords are untouched", async () => {
    useDeviceStore.setState({ reducedMotion: true });
    const zone2 = fullZone(2);
    const coords = zone2.map((c) => ({ ...c.coord }));
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 2, streamedZoneItems: { 2: zone2 } });
    const { container } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    frame();
    const y0 = r3f.camera!.position.y;
    await setWorld(4, 2);
    frame();
    expect(Math.abs(r3f.camera!.position.y - y0 - P)).toBeLessThanOrEqual(1e-9);
    expect(container.querySelector("section")!.getAttribute("data-sky-current-zone")).toBe("2");
    expect(zones.setCurrentStretch).not.toHaveBeenCalledWith(4);
    const after = useWorldStore.getState().streamedZoneItems[2];
    after.forEach((item, i) => {
      expect(item).toBe(zone2[i]);
      expect(item.coord).toEqual(coords[i]);
    });
  });

  it("NVG3 reduced motion, a viewer in the newest zone: the camera stays and the pagination follows the new newest zone", async () => {
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3, streamedZoneItems: { 3: fullZone(3) } });
    render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    frame();
    const y0 = r3f.camera!.position.y;
    await setWorld(4, 3);
    frame();
    expect(Math.abs(r3f.camera!.position.y - y0)).toBeLessThanOrEqual(1e-9);
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(4);
  });

  it("NVG4 with motion, the growth starts one rise: the camera rides it for a zone-2 viewer, not for a newest viewer", async () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 2 });
    const a = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    rise.start.mockClear();
    await setWorld(4, 2);
    expect(rise.start).toHaveBeenCalledTimes(1);
    expect(rise.start).toHaveBeenLastCalledWith(expect.anything(), P, true, false);
    a.unmount();

    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3 });
    render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    await flush();
    rise.start.mockClear();
    await setWorld(4, 3);
    expect(rise.start).toHaveBeenCalledTimes(1);
    expect(rise.start).toHaveBeenLastCalledWith(expect.anything(), P, false, false);
  });
});
