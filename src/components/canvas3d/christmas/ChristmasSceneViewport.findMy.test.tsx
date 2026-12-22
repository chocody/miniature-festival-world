import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { bandFocusDepth } from "@/core/camera/treeRig";
import { slotsOfBand } from "@/core/world/growingTree";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_CAMERA_OFFSET, CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import type { ChristmasTreeAssets } from "./christmasTreeMeshes";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";

/*
 * MFW-111: Find My on the tree through the real viewport (useTreeCamera + TreeCameraRig handle + useChristmasFindMy). The r3f / spring /
 * pagination mocks are copied from ChristmasSceneViewport.test.tsx (that file stays untouched).
 */

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null }));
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
    useFrame: noop,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});

const loader = vi.hoisted(() => ({ load: vi.fn(() => new Promise<never>(() => {})) }));
vi.mock("@/components/models/christmas/ornamentDesignLoader", () => ({ loadOrnamentDesign: loader.load }));

const pagination = vi.hoisted(() => ({
  setStreamRadius: vi.fn(),
  setCurrentStretch: vi.fn(),
  unregisterTravel: vi.fn(),
  registerTravelDriver: vi.fn(),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => pagination }));

// TreeCameraRig's spring: flights only record api.start (no frames run here); reduced motion cuts through api.set.
const spring = vi.hoisted(() => ({
  springs: { yawRad: { get: () => 0 }, depth: { get: () => 0 } },
  api: { set: () => {}, start: () => {}, stop: () => {} },
}));
vi.mock("@react-spring/three", () => ({ useSpring: () => [spring.springs, spring.api] }));

const created = vi.hoisted(() => ({ assets: [] as ChristmasTreeAssets[] }));
vi.mock("./christmasTreeMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasTreeMeshes")>();
  return {
    ...actual,
    createChristmasTreeAssets: (...args: Parameters<typeof actual.createChristmasTreeAssets>) => {
      const a = actual.createChristmasTreeAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});

const M = CHRISTMAS_TREE_BAND_METRICS;
const EPS = 1e-9;
const focusYOf = (n: number, band: number = n) =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT).focusY;
const camera = () => r3f.camera!;

const MINE: PublicCreation = {
  id: "mine",
  eventId: "christmas",
  zoneId: 5,
  appearance: { design: "ball_01" },
  coord: { ...slotsOfBand(CHRISTMAS_TREE, 5)[0], angleDeg: 90 },
  publicWishText: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  expiresAt: "2027-01-20T00:00:00.000Z",
  displayName: null,
};

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.setStreamRadius.mockClear();
  pagination.setCurrentStretch.mockClear();
  pagination.unregisterTravel.mockClear();
  pagination.registerTravelDriver.mockReset();
  pagination.registerTravelDriver.mockImplementation(() => pagination.unregisterTravel);
  spring.api.set = vi.fn();
  spring.api.start = vi.fn();
  spring.api.stop = vi.fn();
  loader.load.mockClear();
  created.assets.length = 0;
  r3f.camera = null;
});
afterEach(() => cleanup());

/** Band 5 of a directory that has not grown yet (zoneCount 3): n = max(zoneCount, band) = 5. */
function openBand5() {
  useWorldStore.setState({ zoneCount: 3, currentZoneId: 5, zoneItems: [MINE], streamedZoneItems: { 5: [MINE] } });
  render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
}
const findMine = () =>
  act(() => useWorldStore.setState((s) => ({ focusedCreationId: "mine", focusRequestId: s.focusRequestId + 1 })));

describe("ChristmasSceneViewport Find My (MFW-111)", () => {
  it("VF1 reduced motion: an instant cut to the band focus facing the ornament", () => {
    useDeviceStore.setState({ reducedMotion: true });
    openBand5();
    findMine();
    const p = camera().position;
    expect(Math.abs(Math.atan2(p.x, p.z) - Math.PI / 2)).toBeLessThanOrEqual(EPS);
    expect(Math.abs(p.y - (focusYOf(5) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    expect(spring.api.start).not.toHaveBeenCalled();
  });

  it("VF2 normal motion: one spring flight to the Find My pose", () => {
    openBand5();
    vi.mocked(spring.api.start).mockClear();
    findMine();
    expect(spring.api.start).toHaveBeenCalledTimes(1);
    expect(spring.api.start).toHaveBeenCalledWith(
      expect.objectContaining({ to: { yawRad: Math.PI / 2, depth: bandFocusDepth(M, 5, 5) } }),
    );
  });

  it("VF3 the request never moves the current band and writes no store field", () => {
    openBand5();
    pagination.setCurrentStretch.mockClear();
    const world = vi.spyOn(useWorldStore, "setState");
    const ui = vi.spyOn(useUIStore, "setState");
    findMine();
    expect(pagination.setCurrentStretch).not.toHaveBeenCalled();
    expect(world).toHaveBeenCalledTimes(1); // the request itself
    expect(ui).not.toHaveBeenCalled();
    world.mockRestore();
    ui.mockRestore();
  });

  describe("the guiding star (MFW-170)", () => {
    const section = () => document.querySelector<HTMLElement>("[data-christmas-scene]")!;
    // jsdom has no pointer capture.
    const capture = { setPointerCapture: vi.fn(), hasPointerCapture: () => false, releasePointerCapture: vi.fn() };
    beforeEach(() => void Object.assign(HTMLElement.prototype, capture));
    afterEach(() => {
      for (const key of Object.keys(capture)) Reflect.deleteProperty(HTMLElement.prototype, key);
    });

    it("VF4 Find My sends the star; a drag, a twist, the rotate button or the navigator removes it at once", () => {
      openBand5();
      expect(section().dataset.guidingStar).toBeUndefined();
      const pointer = (type: "Down" | "Move" | "Up", pointerId: number, x: number, y: number) =>
        fireEvent[`pointer${type}`](section(), { pointerId, clientX: x, clientY: y });
      const moves: Record<string, () => void> = {
        drag() {
          pointer("Down", 1, 100, 100);
          pointer("Move", 1, 140, 100);
          pointer("Up", 1, 140, 100);
        },
        twist() {
          pointer("Down", 1, 100, 100);
          pointer("Down", 2, 200, 100);
          pointer("Move", 2, 180, 160);
          pointer("Move", 2, 150, 190);
          pointer("Up", 2, 150, 190);
          pointer("Up", 1, 100, 100);
        },
        rotate: () => act(() => useUIStore.setState((s) => ({ viewRotateRequestId: s.viewRotateRequestId + 1 }))),
        navigator: () => act(() => pagination.registerTravelDriver.mock.lastCall![0](1)),
      };
      for (const [name, move] of Object.entries(moves)) {
        findMine();
        expect(section().dataset.guidingStar, name).toBe("lead");
        findMine(); // again: retargeted, still one star
        expect(section().dataset.guidingStar, name).toBe("lead");
        move();
        expect(section().dataset.guidingStar, name).toBe("idle");
      }
    });

    it("VF5 a mode change removes the star; a tap does not", () => {
      useWorldStore.setState({ zoneCount: 3, currentZoneId: 5, zoneItems: [MINE], streamedZoneItems: { 5: [MINE] } });
      const view = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
      findMine();
      fireEvent.pointerDown(section(), { pointerId: 1, clientX: 100, clientY: 100 });
      fireEvent.pointerUp(section(), { pointerId: 1, clientX: 100, clientY: 100 });
      expect(section().dataset.guidingStar).toBe("lead");
      view.rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
      expect(section().dataset.guidingStar).toBe("idle");
    });
  });
});
