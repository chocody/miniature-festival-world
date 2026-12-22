import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import {
  NEW_YEAR_SHOOTING_STAR_MOTION as MOTION,
  NEW_YEAR_SHOOTING_STAR_TIMING as TIMING,
} from "@/config/events/newYear.shootingStar.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { skyFindMyPose } from "@/core/camera/skyFindMy";
import { skySlots } from "@/core/world/constellationSky";
import type { WishFlight, WishFlightProps } from "@/core/world/wishFlight";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import type { NewYearShootingStarProps } from "./NewYearShootingStar";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

/* MFW-176: the shooting star in the viewport: its timer and gates, the tap on it, and the flight to the wish. */

type FrameCallback = (state: { invalidate: () => void; camera: OrthographicCamera; size: { width: number; height: number } }, delta: number) => void;
const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, useFrame: vi.fn<(cb: FrameCallback) => void>(), invalidate: vi.fn() }));
const canvasClick = vi.hoisted(() => vi.fn());
const [WIDTH, HEIGHT] = vi.hoisted(() => [390, 844]);
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  function Canvas(props: { children?: React.ReactNode; onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0.1, 40));
    const ref = React.useRef<HTMLDivElement>(null);
    const { onCreated } = props;
    React.useEffect(() => {
      r3f.camera = camera;
      onCreated?.({ camera, invalidate: r3f.invalidate });
      ref.current?.addEventListener("click", canvasClick); // as R3F: a native listener
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas", ref }, props.children);
  }
  return {
    Canvas,
    useFrame: r3f.useFrame,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  };
});
vi.mock("@/components/models/newYear/starDesignLoader", () => ({ loadStarDesign: () => new Promise<never>(() => {}) }));

const N = 6;
const SLOTS = skySlots(NEW_YEAR_SKY);
const WISH_ID = "z2-32";
const zone2 = SLOTS.map(
  (coord, i) =>
    ({
      id: `z2-${i}`,
      eventId: "new_year",
      zoneId: 2,
      appearance: { design: STAR_DESIGN_IDS[0] },
      coord: { ...coord },
      publicWishText: "สวัสดีปีใหม่",
      createdAt: "2026-12-28T00:00:00.000Z",
      expiresAt: "2099-01-01T00:00:00.000Z",
      displayName: null,
    }) as unknown as PublicCreation,
);

const onTapped = vi.fn();
const onArrive = vi.fn();
const onCancel = vi.fn();
const starProps = (extra: Partial<NewYearShootingStarProps> = {}): NewYearShootingStarProps => ({
  allowed: true,
  waiting: false,
  onTapped,
  readObstacles: () => [],
  ...extra,
});
const wishProps = (flight: WishFlight | null): WishFlightProps => ({ flight, onArrive, onCancel });

const section = () => document.querySelector<HTMLElement>("[data-new-year-scene]")!;
const phase = () => section().dataset.shootingStar ?? "idle"; // written once the canvas has a section to write on
/** One frame; true when the scene asked for another. */
function frame(ms = 16): boolean {
  const invalidate = vi.fn();
  act(() => {
    vi.advanceTimersByTime(ms);
    r3f.useFrame.mock.lastCall![0]({ invalidate, camera: r3f.camera!, size: { width: WIDTH, height: HEIGHT } }, ms / 1_000);
  });
  return invalidate.mock.calls.length > 0;
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
function head(ageMs: number): { x: number; y: number } {
  const [x0, y0, dx, dy, bow] = section().dataset.shootingStarPath!.split(" ").map(Number);
  const u = ageMs / MOTION.crossMs;
  return { x: x0 + dx * u, y: y0 + dy * u - 4 * bow * u * (1 - u) };
}
function tap(at: { x: number; y: number }, moved = 0): void {
  const canvas = screen.getByTestId("r3f-canvas");
  const point = { clientX: at.x, clientY: at.y, pointerId: 1, button: 0 };
  fireEvent.pointerDown(canvas, point);
  if (moved > 0) {
    fireEvent.pointerMove(canvas, { ...point, clientY: at.y + moved / 2 });
    fireEvent.pointerMove(canvas, { ...point, clientY: at.y + moved });
  }
  fireEvent.pointerUp(canvas, { ...point, clientY: at.y + moved });
  fireEvent.click(canvas, { ...point, clientY: at.y + moved });
}
type ViewportProps = Parameters<typeof NewYearSceneViewport>[0];
async function mount(props: Partial<ViewportProps> = {}) {
  const view = render(<NewYearSceneViewport mode="WORLD_EXPLORE" shootingStar={starProps()} wishFlight={wishProps(null)} {...props} />);
  await act(async () => {});
  frame();
  return (next: Partial<ViewportProps>) =>
    view.rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" shootingStar={starProps()} wishFlight={wishProps(null)} {...next} />);
}
/** Waits for the first star and a third of its crossing. */
function meet(): { x: number; y: number } {
  wait(TIMING.firstMs.max);
  expect(phase()).toBe("crossing");
  return head(0);
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-29T12:00:00Z") });
  vi.spyOn(Math, "random").mockReturnValue(0.999);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, WIDTH, HEIGHT));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(HEIGHT);
  HTMLElement.prototype.hasPointerCapture = () => false; // not in jsdom
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "LOW", reducedMotion: false }, true);
  useWorldStore.setState({ ...useWorldStore.getInitialState(), eventId: "new_year", zoneCount: N, currentZoneId: N, streamedZoneItems: { 2: zone2 } }, true);
  r3f.camera = null;
  for (const mock of [r3f.useFrame, r3f.invalidate, canvasClick, onTapped, onArrive, onCancel]) mock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the shooting star (MFW-176)", () => {
  it("VS1 a timer starts it, it asks for frames only while it crosses, and a missed one does nothing", async () => {
    await mount();
    expect(phase()).toBe("idle");
    while (frame()); // the camera and the stars come to rest
    r3f.invalidate.mockClear();
    wait(TIMING.firstMs.max - 5_000);
    expect(r3f.invalidate).not.toHaveBeenCalled();
    wait(5_000);
    expect(phase()).toBe("crossing");
    expect(r3f.invalidate).toHaveBeenCalledTimes(1);
    expect(frame(100)).toBe(true);
    expect(frame(MOTION.crossMs)).toBe(false);
    expect(phase()).toBe("idle");
    r3f.invalidate.mockClear();
    wait(TIMING.gapMs.max - 10_000);
    expect(r3f.invalidate).not.toHaveBeenCalled();
    wait(10_000);
    expect(phase()).toBe("crossing");
    expect(onTapped).not.toHaveBeenCalled();
  });

  it("VS2 never while it is not allowed; one on its way goes when the gate closes", async () => {
    const update = await mount({ shootingStar: starProps({ allowed: false }) });
    wait(10 * TIMING.gapMs.max);
    expect(phase()).toBe("idle");
    update({});
    wait(TIMING.firstMs.max);
    expect(phase()).toBe("crossing");
    frame(500);
    update({ shootingStar: starProps({ allowed: false }) });
    expect(frame(50)).toBe(true);
    expect(phase()).toBe("leaving");
    expect(frame(MOTION.dismissMs)).toBe(false);
    expect(phase()).toBe("idle");
    wait(10 * TIMING.gapMs.max);
    expect(phase()).toBe("idle");
  });

  it("VS3 a hidden tab saves none up", async () => {
    await mount();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    wait(3_600_000);
    expect(phase()).toBe("idle");
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    wait(TIMING.settleMs - 1);
    expect(phase()).toBe("idle");
    wait(1);
    expect(phase()).toBe("crossing");
  });

  it("VS4 no star without room, in another step, or while Find My holds the zoom", async () => {
    const full = starProps({ readObstacles: () => [{ left: 0, top: 0, right: WIDTH, bottom: HEIGHT }] });
    const update = await mount({ shootingStar: full });
    wait(5 * TIMING.gapMs.max);
    expect(phase()).toBe("idle");
    update({ mode: "RITUAL_RELEASE" });
    wait(5 * TIMING.gapMs.max);
    expect(phase()).toBe("idle");
    update({});
    act(() => useWorldStore.setState((s) => ({ focusedCreationId: WISH_ID, focusRequestId: s.focusRequestId + 1 })));
    wait(5 * TIMING.gapMs.max);
    expect(phase()).toBe("idle");
  });

  it("VS5 a tap is the star's alone: nothing behind it gets the click; the star waits for the wish, then goes", async () => {
    const update = await mount();
    const at = meet();
    frame(600);
    const now = head(600);
    expect(now).not.toEqual(at);
    tap({ x: now.x + 20, y: now.y - 20 }); // well beside it
    expect(onTapped).toHaveBeenCalledTimes(1);
    expect(canvasClick).not.toHaveBeenCalled();
    update({ shootingStar: starProps({ allowed: false, waiting: true }) });
    frame(MOTION.catchMs);
    expect(phase()).toBe("caught");
    frame(3_000);
    expect(phase()).toBe("caught");
    update({ shootingStar: starProps({ allowed: false }) });
    frame();
    frame(MOTION.dismissMs);
    expect(phase()).toBe("idle");
    tap(now); // no star: the sky's own tap
    expect(onTapped).toHaveBeenCalledTimes(1);
    expect(canvasClick).toHaveBeenCalledTimes(1);
  });

  it("VS6 a tap beside it reaches the sky; a drag that begins on it pans and opens nothing", async () => {
    await mount();
    meet();
    frame(600);
    const now = head(600);
    tap({ x: now.x, y: now.y + 120 });
    expect(canvasClick).toHaveBeenCalledTimes(1);
    const y = r3f.camera!.position.y;
    tap(now, 60);
    frame();
    expect(section().dataset.sceneInput).toBe("PAN_END");
    expect(r3f.camera!.position.y).not.toBe(y);
    expect(onTapped).not.toHaveBeenCalled();
    expect(canvasClick).toHaveBeenCalledTimes(1);
  });

  it("VS6b the gate closing while the finger is down opens nothing", async () => {
    const update = await mount();
    meet();
    frame(600);
    const at = head(600);
    const point = { clientX: at.x, clientY: at.y, pointerId: 1, button: 0 };
    fireEvent.pointerDown(screen.getByTestId("r3f-canvas"), point);
    update({ shootingStar: starProps({ allowed: false }) });
    fireEvent.pointerUp(screen.getByTestId("r3f-canvas"), point);
    expect(onTapped).not.toHaveBeenCalled();
  });

  it("VS7 reduced motion: turning it on takes a crossing star away at once", async () => {
    const update = await mount();
    meet();
    frame(600);
    act(() => useDeviceStore.setState({ reducedMotion: true }));
    update({ shootingStar: starProps({ allowed: false }) });
    frame();
    expect(phase()).toBe("idle");
  });
});

describe("the flight to the wish (MFW-176)", () => {
  const FLIGHT: WishFlight = { id: WISH_ID, zoneId: 2, seq: 7 };
  const POSE = skyFindMyPose(NEW_YEAR_SKY_RIG_METRICS, NEW_YEAR_SKY, N, 2, SLOTS[32]);

  it("VS8 flies as Find My does, without its mark, and says once that it is there", async () => {
    const update = await mount();
    update({ wishFlight: wishProps(FLIGHT) });
    let frames = 0;
    while (onArrive.mock.calls.length === 0 && frames++ < 2_000) {
      expect(section().dataset.skyZoom === "in" || frames < 3).toBe(true);
      frame();
    }
    expect(onArrive).toHaveBeenCalledExactlyOnceWith(7);
    expect(r3f.camera!.position.x).toBe(POSE.panX);
    expect(onCancel).not.toHaveBeenCalled();
    expect(useWorldStore.getState().focusedCreationId).toBeNull();
    update({}); // the bubble is open now: the flight is over and the camera stays
    for (let i = 0; i < 10; i++) frame();
    expect(section().dataset.skyZoom).toBe("in");
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it("VS9 reduced motion: a cut", async () => {
    useDeviceStore.setState({ reducedMotion: true });
    const update = await mount();
    update({ wishFlight: wishProps(FLIGHT) });
    frame();
    frame();
    expect(onArrive).toHaveBeenCalledExactlyOnceWith(7);
    expect(r3f.camera!.position.x).toBe(POSE.panX);
  });

  it.each([
    ["a drag", () => tap({ x: 200, y: 300 }, 60)],
    ["the navigator", () => act(() => useWorldStore.setState({ currentZoneId: 5 }))],
  ])("VS10 %s ends it: no arrival, and the normal view comes back", async (_, take) => {
    const update = await mount();
    update({ wishFlight: wishProps(FLIGHT) });
    for (let i = 0; i < 5; i++) frame();
    take();
    for (let i = 0; i < 5; i++) frame();
    expect(onCancel).toHaveBeenCalled();
    update({});
    for (let i = 0; i < 1_000; i++) frame();
    expect(onArrive).not.toHaveBeenCalled();
    expect(section().dataset.skyZoom).toBe("out");
  });

  it("VS11 the show ends it; a star that is gone ends it before it starts; another Find My takes over and keeps its zoom", async () => {
    const update = await mount();
    update({ wishFlight: wishProps(FLIGHT) });
    for (let i = 0; i < 5; i++) frame();
    update({ wishFlight: wishProps(FLIGHT), fireworkShowAtMs: Date.now() });
    frame();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(section().dataset.skyZoom).toBe("out");

    onCancel.mockClear();
    update({ wishFlight: wishProps({ ...FLIGHT, id: "gone", seq: 8 }) });
    expect(onCancel).toHaveBeenCalledTimes(1);

    onCancel.mockClear();
    update({ wishFlight: wishProps({ ...FLIGHT, seq: 9 }) });
    for (let i = 0; i < 5; i++) frame();
    act(() => useWorldStore.setState((s) => ({ focusedCreationId: "z2-3", focusRequestId: s.focusRequestId + 1 })));
    expect(onCancel).toHaveBeenCalledTimes(1);
    update({});
    for (let i = 0; i < 1_000; i++) frame();
    expect(section().dataset.skyZoom).toBe("in");
    expect(onArrive).not.toHaveBeenCalled();
  });
});
