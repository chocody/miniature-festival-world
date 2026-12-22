import { cleanup, renderHook } from "@testing-library/react";
import { OrthographicCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { bandFocusDepth, createTreeRigState, treeTopY } from "@/core/camera/treeRig";
import type { CountdownPhase } from "@/core/events/countdown";
import type { InteractionMode } from "@/core/interaction";
import { applyNewYearSkyPose, NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { useCountdownSky } from "./useCountdownSky";

/* MFW-179 (17-39): the countdown's layer keeps its place in the sky. */

const M = NEW_YEAR_SKY_RIG_METRICS;
const SIZE = { width: 390, height: 844 };
const FRAMED = 52;
/** A star of the newest zone, on the sky plane. */
const STAR = new Vector3(NEW_YEAR_SKY.centerX + 0.4, NEW_YEAR_SKY.baseY + 1, NEW_YEAR_SKY.planeZ);

let camera: OrthographicCamera;
let layer: HTMLElement;
interface Props {
  mode: InteractionMode | null;
  phase: CountdownPhase | null;
  zone: number;
  zoneCount: number;
}
const EXPLORE: Props = { mode: "WORLD_EXPLORE", phase: "before", zone: 6, zoneCount: 6 };

function place(zoneCount: number, depth: number, panX = 0, factor = 1): number {
  const rig = createTreeRigState(depth);
  rig.panX = panX;
  applyNewYearSkyPose(camera, rig, zoneCount, FRAMED * factor);
  camera.updateMatrixWorld();
  return treeTopY(M, zoneCount);
}
const home = (n: number) => bandFocusDepth(M, n, n);

/** Client px from the middle of the stage. */
function onScreen(world: Vector3): { x: number; y: number } {
  const v = world.clone().project(camera);
  return { x: (v.x * SIZE.width) / 2, y: (-v.y * SIZE.height) / 2 };
}
/** Where the layer's transform puts a point that is at `p` in the unmoved layer. */
function moved(p: { x: number; y: number }): { x: number; y: number } {
  const t = layer.style.transform;
  if (t === "") return p;
  const [, x, y, , scale] = /^translate3d\((.+)px, (.+)px, 0(?:px)?\)( scale\((.+)\))?$/.exec(t)!;
  const s = Number(scale ?? 1);
  return { x: p.x * s + Number(x), y: p.y * s + Number(y) };
}
function expectSame(a: { x: number; y: number }, b: { x: number; y: number }) {
  expect(Math.abs(a.x - b.x)).toBeLessThan(0.05);
  expect(Math.abs(a.y - b.y)).toBeLessThan(0.05);
}
function mount(initial: Props = EXPLORE) {
  const getCamera = () => camera;
  const getFramedZoom = () => FRAMED;
  const getLayer = () => layer;
  return renderHook(
    (p: Props) =>
      useCountdownSky({ countdown: { getLayer, phase: p.phase }, mode: p.mode, zone: p.zone, zoneCount: p.zoneCount, getCamera, getFramedZoom }),
    { initialProps: initial },
  );
}

beforeEach(() => {
  camera = new OrthographicCamera(-SIZE.width / 2, SIZE.width / 2, SIZE.height / 2, -SIZE.height / 2, 0.1, 200);
  layer = document.createElement("div");
  place(6, home(6));
});
afterEach(cleanup);

describe("useCountdownSky (MFW-179)", () => {
  it("UCS1 in the plaza view the layer is not moved at all", () => {
    const { result } = mount();
    result.current(camera, place(6, home(6)));
    expect(layer.style.transform).toBe("");
    expect(layer.dataset.countdownSky).toBe("horizon");
  });

  it("UCS2 a pan, a climb and the Find My zoom move the digits exactly as far as a star beside them, and back", () => {
    const { result } = mount();
    const before = onScreen(STAR);
    for (const [depth, panX, factor] of [
      [home(6) - 0.7, 0, 1],
      [home(6), 2.5, 1],
      [home(6) - 6, -1.25, 1],
      [home(6) - 2, 1, 5],
    ] as const) {
      result.current(camera, place(6, depth, panX, factor));
      expect(layer.style.transform).not.toBe("");
      expectSame(moved(before), onScreen(STAR));
    }
    result.current(camera, place(6, home(6)));
    expect(layer.style.transform).toBe("");
  });

  it("UCS3 the final minute and midnight hang where the visitor looks and move from there; afterwards the digits are over the plaza again", () => {
    const { result, rerender } = mount({ ...EXPLORE, zone: 4 });
    const away = bandFocusDepth(M, 6, 4);
    result.current(camera, place(6, away, 1));
    expect(layer.style.transform).not.toBe("");
    rerender({ ...EXPLORE, zone: 4, phase: "final_minute" });
    expect(layer.style.transform).toBe("");
    expect(layer.dataset.countdownSky).toBe("zenith");
    result.current(camera, place(6, away - 1, 1));
    expect(layer.style.transform).not.toBe("");
    rerender({ ...EXPLORE, zone: 4, phase: "show" });
    expect(layer.style.transform).toBe("");
    // The greeting is the same banner: it does not jump back in front of the visitor.
    result.current(camera, place(6, away, 1));
    const dragged = layer.style.transform;
    expect(dragged).not.toBe("");
    rerender({ ...EXPLORE, zone: 4, phase: "greeting" });
    expect(layer.style.transform).toBe(dragged);
    rerender({ ...EXPLORE, zone: 4, phase: "after" });
    expect(layer.dataset.countdownSky).toBe("horizon");
    result.current(camera, place(6, home(6)));
    expect(layer.style.transform).toBe("");
  });

  it("UCS4 a new zone at midnight: the digits stay in front of a visitor higher up, and over the plaza for the one at the newest zone", () => {
    const away = bandFocusDepth(M, 6, 4);
    const { result, rerender } = mount({ ...EXPLORE, zone: 4 });
    result.current(camera, place(6, away));
    rerender({ ...EXPLORE, zone: 4, phase: "show" });
    result.current(camera, place(7, away)); // the sky rose by one zone and the camera with it
    expect(layer.style.transform).toBe("");
    cleanup();
    const newest = mount();
    newest.result.current(camera, place(6, home(6)));
    newest.rerender({ ...EXPLORE, phase: "show" });
    newest.result.current(camera, place(7, home(7)));
    expect(layer.style.transform).toBe("");
  });

  it("UCS5 customizing and sending do not move the digits, whatever the camera does; the veil follows the open zone", () => {
    const { result, rerender } = mount();
    result.current(camera, place(6, home(6) - 3, 1));
    for (const mode of ["CUSTOMIZE", "RITUAL_RELEASE", null] as const) {
      rerender({ ...EXPLORE, mode });
      expect(layer.style.transform).toBe("");
      result.current(camera, place(6, home(6) - 2, 2));
      expect(layer.style.transform).toBe("");
      expect(layer.dataset.countdownSky).toBe("horizon");
    }
    rerender({ ...EXPLORE, mode: "RITUAL_RELEASE", zone: 5 });
    expect(layer.dataset.countdownSky).toBe("zenith");
    rerender(EXPLORE);
    expect(layer.style.transform).not.toBe("");
    expect(layer.dataset.countdownSky).toBe("horizon");
  });

  it("UCS6 a frame that moved nothing writes nothing; leaving the scene puts the layer back", () => {
    const { result, unmount } = mount();
    const top = place(6, home(6) - 1);
    result.current(camera, top);
    const written = layer.style.transform;
    layer.style.transform = "none";
    result.current(camera, top);
    expect(layer.style.transform).toBe("none");
    layer.style.transform = written;
    unmount();
    expect(layer.style.transform).toBe("");
  });

  it("UCS7 without a countdown layer nothing happens", () => {
    const { result } = renderHook(() =>
      useCountdownSky({ countdown: undefined, mode: "WORLD_EXPLORE", zone: 1, zoneCount: 1, getCamera: () => null, getFramedZoom: () => FRAMED }),
    );
    expect(() => result.current(camera, place(1, home(1) - 1))).not.toThrow();
  });
});
