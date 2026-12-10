import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import type { InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NewYearSceneViewport } from "./NewYearSceneViewport";
import type { NewYearStarInspectProps } from "./starInspect";

/* MFW-145: the viewport hands the star inspect prop to the stars in WORLD_EXPLORE only. */

const seen = vi.hoisted(() => ({ inspect: [] as unknown[] }));
vi.mock("./NewYearStars", () => ({
  NewYearStars: ({ inspect }: { inspect?: unknown }) => {
    seen.inspect.push(inspect);
    return null;
  },
}));
vi.mock("@react-spring/three", () => {
  throw new Error("the New Year viewport must not use a spring");
});
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: {
    children?: React.ReactNode;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas" }, props.children);
  }
  return {
    Canvas,
    useFrame: vi.fn(),
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});
vi.mock("@/components/models/newYear/starDesignLoader", () => ({
  loadStarDesign: () => new Promise<never>(() => {}),
}));

beforeEach(() => {
  seen.inspect.length = 0;
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
});
afterEach(cleanup);

describe("NewYearSceneViewport star inspect (MFW-145)", () => {
  it("VI1 inspect is the starInspect object in WORLD_EXPLORE, undefined in CUSTOMIZE and RITUAL_RELEASE", () => {
    const starInspect: NewYearStarInspectProps = { onStarTapped: vi.fn(), bubbleId: null, bubbleRef: { current: null } };
    for (const [mode, want] of [
      ["WORLD_EXPLORE", starInspect],
      ["CUSTOMIZE", undefined],
      ["RITUAL_RELEASE", undefined],
    ] as [InteractionMode, unknown][]) {
      seen.inspect.length = 0;
      const { unmount } = render(<NewYearSceneViewport mode={mode} starInspect={starInspect} />);
      expect(seen.inspect.length, mode).toBeGreaterThan(0);
      expect(seen.inspect[seen.inspect.length - 1], mode).toBe(want);
      unmount();
    }
  });
});
