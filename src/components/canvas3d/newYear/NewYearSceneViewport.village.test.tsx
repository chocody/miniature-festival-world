import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import type { InteractionMode } from "@/core/interaction";
import {
  NEW_YEAR_PLAZA_FX_OBJECT_NAMES,
  NEW_YEAR_PLAZA_TURN_GROUP_NAME,
  NEW_YEAR_SKY_RISE_GROUP_NAME,
} from "./newYearSceneNames";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES } from "./newYearVillageLayout";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, useFrame: vi.fn() }));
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

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  r3f.camera = null;
});
afterEach(cleanup);

const ROOT = `group[name="${NEW_YEAR_VILLAGE_OBJECT_NAMES.root}"]`;

describe("NewYearSceneViewport village (MFW-136)", () => {
  it("NVV1 the village root renders exactly once in every mode", () => {
    for (const mode of ["CUSTOMIZE", "WORLD_EXPLORE", "RITUAL_RELEASE"] as InteractionMode[]) {
      const { container, unmount } = render(<NewYearSceneViewport mode={mode} />);
      expect(container.querySelectorAll(ROOT), mode).toHaveLength(1);
      unmount();
    }
  });

  it("NVV2 on HIGH the village draw count (10) does not depend on the zone count", () => {
    for (const zoneCount of [null, 6, 301]) {
      useWorldStore.setState({ zoneCount });
      const { container, unmount } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
      expect(container.querySelectorAll('[name^="new-year-village-"]'), String(zoneCount)).toHaveLength(10);
      unmount();
    }
  });

  it("NVV3 LOW draws 7 parts and keeps a single root", () => {
    const { container } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    act(() => useDeviceStore.setState({ qualityTier: "LOW" }));
    expect(container.querySelectorAll('[name^="new-year-village-"]')).toHaveLength(7);
    expect(container.querySelectorAll(ROOT)).toHaveLength(1);
  });

  it("NVV4 (MFW-167) the village, the pads and their tap proxies, and the sign turn together; the stars never do", () => {
    const { container } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(container.querySelectorAll(`group[name="${NEW_YEAR_PLAZA_TURN_GROUP_NAME}"]`)).toHaveLength(1);
    const turn = container.querySelector(`group[name="${NEW_YEAR_PLAZA_TURN_GROUP_NAME}"]`)!;
    expect(turn.querySelectorAll(ROOT)).toHaveLength(1);
    expect(turn.querySelectorAll(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpads}"]`)).toHaveLength(1);
    expect(turn.querySelectorAll(`[name^="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}"]`).length).toBeGreaterThan(0);
    expect(turn.querySelectorAll(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.groundTap}"]`)).toHaveLength(1);
    // The sign itself is in the group by NE-T1; here its tap proxy.
    expect(turn.querySelectorAll(`[name="${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap}"]`)).toHaveLength(1);
    expect(turn.querySelectorAll(`group[name="${NEW_YEAR_SKY_RISE_GROUP_NAME}"]`)).toHaveLength(0);
    expect(container.querySelectorAll(`group[name="${NEW_YEAR_SKY_RISE_GROUP_NAME}"]`)).toHaveLength(1);
  });
});
