import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { NEW_YEAR_SEND_GHOST_NAME } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { beginSkyFlight } from "@/core/camera/skyRig";
import { bandFocusDepth, treeTopY } from "@/core/camera/treeRig";
import type { InteractionMode } from "@/core/interaction";
import type { SkySlot } from "@/core/ritual/ritualStateMachine";
import { skySlotKey, skySlots } from "@/core/world/constellationSky";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
const M = NEW_YEAR_SKY_RIG_METRICS;

/* MFW-141: send mode in the viewport — the open zone and camera hold, the ghost attributes, the ghost mesh and the gesture hook. */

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
    "aria-label"?: string;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      r3f.camera = camera;
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas", "aria-label": props["aria-label"] }, props.children);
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
const zones = vi.hoisted(() => ({ setCurrentStretch: vi.fn(), setStreamRadius: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones }));
vi.mock("@/core/camera/skyRig", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/camera/skyRig")>();
  return { ...actual, beginSkyFlight: vi.fn(actual.beginSkyFlight) };
});

const S = skySlots(NEW_YEAR_SKY);
function star(id: string, zone: number, slot: number): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design: "star_classic_01" },
    coord: { ...S[slot] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const firstTen = (z: number) => Array.from({ length: 10 }, (_, i) => star(`z${z}-${i}`, z, i));
const fullZone = (z: number) => S.map((_, i) => star(`z${z}-${i}`, z, i));
const flush = () => act(async () => {});
const section = () => screen.getByLabelText(NEW_YEAR_SCENE_SECTION_LABEL);
const GHOST_SELECTOR = `primitive[name="${NEW_YEAR_SEND_GHOST_NAME}"]`;

function stubCapture(el: HTMLElement) {
  el.setPointerCapture = vi.fn();
  el.hasPointerCapture = vi.fn(() => false);
  el.releasePointerCapture = vi.fn();
}

function mount(mode: InteractionMode = "RITUAL_RELEASE") {
  const ghostRef = createRef<SkySlot | null>() as RefObject<SkySlot | null>;
  const onSend = vi.fn<(slot: SkySlot) => void>();
  const onReady = vi.fn<(ready: boolean) => void>();
  const utils = render(<NewYearSceneViewport mode={mode} sendGhostRef={ghostRef} onSend={onSend} onSendGhostReady={onReady} />);
  return { ...utils, ghostRef, onSend, onReady };
}

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...useWorldStore.getInitialState(), zoneCount: 6, currentZoneId: 6, streamedZoneItems: { 6: firstTen(6) } }, true);
  useUIStore.setState({ ...useUIStore.getInitialState() }, true);
  zones.setCurrentStretch.mockClear();
  vi.mocked(beginSkyFlight).mockClear();
  r3f.camera = null;
});
afterEach(cleanup);

describe("NewYearSceneViewport send mode (MFW-141)", () => {
  it("SV1 RITUAL_RELEASE, zone 6 with free slots → open zone 6, held; a free default ghost; ready; the ref", async () => {
    const { ghostRef, onReady } = mount();
    await flush();
    const el = section();
    expect(el.dataset.sendZone).toBe("6");
    expect(el.dataset.sendZoneVirtual).toBe("false");
    expect(el.dataset.skyZoneCount).toBe("6");
    expect(el.dataset.skyCurrentZone).toBe("6");
    // MFW-178: spread over the free slots, never one of the ten taken ones (the choice itself: skySend.test.ts SS10).
    expect(S.slice(10).map((s) => `6|${skySlotKey(s)}`)).toContain(el.dataset.sendGhost);
    expect(onReady).toHaveBeenCalledWith(true);
    expect(el.dataset.sendGhost).toBe(`6|${skySlotKey(ghostRef.current!)}`);
  });

  it("SV2 zone 6 full → a virtual zone 7: the sky shows 7 zones and holds zone 7; the default ghost is there", async () => {
    useWorldStore.setState({ streamedZoneItems: { 6: fullZone(6) } });
    mount();
    await flush();
    const el = section();
    expect(el.dataset.sendZone).toBe("7");
    expect(el.dataset.sendZoneVirtual).toBe("true");
    expect(el.dataset.skyZoneCount).toBe("7");
    expect(el.dataset.skyCurrentZone).toBe("7");
    expect(S.map((s) => `7|${skySlotKey(s)}`)).toContain(el.dataset.sendGhost);
  });

  it("SV3 WORLD_EXPLORE → no send attributes, no ghost mesh", async () => {
    const { container } = mount("WORLD_EXPLORE");
    await flush();
    const el = section();
    expect(el.dataset.sendZone).toBeUndefined();
    expect(el.dataset.sendZoneVirtual).toBeUndefined();
    expect(el.dataset.sendGhost).toBeUndefined();
    expect(container.querySelector(GHOST_SELECTOR)).toBeNull();
  });

  it("SV4 RITUAL_RELEASE mounts the ghost mesh", async () => {
    const { container } = mount();
    await flush();
    expect(container.querySelectorAll(GHOST_SELECTOR)).toHaveLength(1);
  });

  it("SV5 a press and release at one point is a TAP; the hero pointer handlers still run", async () => {
    mount();
    await flush();
    const el = section();
    stubCapture(el);
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 195, clientY: 300 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 195, clientY: 300 });
    expect(el.dataset.sendGesture).toBe("TAP");
    expect(el.hasPointerCapture).toHaveBeenCalledWith(1);
  });

  // MFW-143: zone 6 of 6 is the newest zone, so a viewer there follows the growth in place (the MFW-109 tree growth rule: the sky rises, the
  // camera does not fly); the old flight to zone 7 is gone, the pagination follows zone 7 instead.
  it.each([false, true] as const)("SV6 zone 6 filling up in IDLE follows the new zone 7 in place, no flight (reduced motion %s)", async (reducedMotion) => {
    useDeviceStore.setState({ reducedMotion });
    mount();
    await flush();
    expect(section().dataset.sendZone).toBe("6");
    vi.mocked(beginSkyFlight).mockClear();
    zones.setCurrentStretch.mockClear();
    act(() => useWorldStore.setState({ streamedZoneItems: { 6: fullZone(6) } }));
    await flush();
    expect(section().dataset.sendZone).toBe("7");
    expect(vi.mocked(beginSkyFlight)).not.toHaveBeenCalled();
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(7);
    // The rig ends on zone 7's focus: run one frame (the jsdom rise group is a DOM node, so give it a position to write).
    const group = document.querySelector('[name="new-year-sky-rise"]') as unknown as { position?: { setY: (y: number) => void } };
    group.position = { setY: () => {} };
    act(() => r3f.useFrame.mock.lastCall![0]({ invalidate: vi.fn(), camera: r3f.camera!, size: { width: 390, height: 844 } }, 0.016));
    const focusY = r3f.camera!.position.y - NEW_YEAR_SKY_RIG.cameraDistance * Math.sin((NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180);
    expect(focusY).toBeCloseTo(treeTopY(M, 7) - bandFocusDepth(M, 7, 7), 9);
  });

  it("SV7 one frame loop: no useFrame in the send modules; the viewport keeps onSceneFrame and has none", () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
    for (const f of [
      "src/components/canvas3d/newYear/useSkySend.ts",
      "src/components/canvas3d/newYear/NewYearSendGhost.tsx",
      "src/core/world/skySend.ts",
    ]) {
      expect(read(f), f).not.toContain("useFrame");
    }
    const viewport = read("src/components/canvas3d/newYear/NewYearSceneViewport.tsx");
    expect(viewport).toContain("onFrame={onSceneFrame}");
    expect(viewport).not.toContain("useFrame(");
  });
});
