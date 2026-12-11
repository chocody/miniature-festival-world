import { act, cleanup, renderHook } from "@testing-library/react";
import { Group, OrthographicCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_PLAZA_TURN } from "@/config/events/newYear.camera.config";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { usePlazaTurn } from "./usePlazaTurn";

/* MFW-167 (backlog 17-32): the plaza turntable hook — where a pan may start, what it turns, the coast and reduced motion. */

const ZOOM = 50;
const BOX = 100;

let now = 0;

function setup(mode: InteractionMode | null = "WORLD_EXPLORE") {
  // An orthographic camera above and in front of the plaza, looking at its centre (the screen centre is on the plaza; the top
  // edge looks past the sky plane).
  const camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  camera.position.set(0, 4, 12);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const section = document.createElement("section");
  section.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: BOX,
    height: BOX,
    right: BOX,
    bottom: BOX,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const requestFrame = vi.fn();
  const { result, rerender } = renderHook(
    ({ m }: { m: InteractionMode | null }) =>
      usePlazaTurn({
        mode: m,
        getCamera: () => camera,
        getZoom: () => ZOOM,
        requestFrame,
        sectionRef: { current: section },
      }),
    { initialProps: { m: mode } },
  );
  const group = new Group();
  result.current.groupRef.current = group;
  return { result, rerender, group, requestFrame };
}

const pan = (deltaX: number, time: number): InteractionAction => ({
  type: "PAN_RIVER",
  deltaX,
  deltaY: 3,
  time,
});
const end = (time: number | null): InteractionAction => ({
  type: "PAN_END",
  time,
});

beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  useDeviceStore.setState({ reducedMotion: false });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("usePlazaTurn (MFW-167)", () => {
  it("UPT1 a pan that starts on the plaza turns the group by the finger's sideways motion only", () => {
    const { result, group, requestFrame } = setup();
    const t = result.current;
    t.pointerDown(BOX / 2, BOX / 2);
    expect(t.onAction(pan(30, 0))).toBe(true);
    expect(requestFrame).toHaveBeenCalled();
    expect(t.tick()).toBe(false);
    expect(group.rotation.y).toBeCloseTo(30 / (ZOOM * NEW_YEAR_PLAZA_TURN.orbitDragRadius), 12);
    expect(group.rotation.x).toBe(0);
    expect(group.rotation.z).toBe(0);
    expect(t.getTurn().depth).toBe(0);
    // Not a pan action: not the turn's.
    expect(t.onAction({ type: "ROTATE_VIEW", deltaRad: 1 })).toBe(false);
  });

  it("UPT2 a pan that starts in the sky, or outside WORLD_EXPLORE, never turns the plaza", () => {
    const { result, rerender, group } = setup();
    result.current.pointerDown(BOX / 2, 0);
    expect(result.current.onAction(pan(30, 0))).toBe(false);
    expect(result.current.onAction(end(5))).toBe(false);
    rerender({ m: "CUSTOMIZE" });
    result.current.pointerDown(BOX / 2, BOX / 2);
    expect(result.current.onAction(pan(30, 10))).toBe(false);
    result.current.tick();
    expect(group.rotation.y).toBe(0);
  });

  it("UPT3 default motion: a quick release coasts on frame by frame and stops; the next down in the sky leaves it alone", () => {
    const { result, group } = setup();
    const t = result.current;
    t.pointerDown(BOX / 2, BOX / 2);
    t.onAction(pan(10, 0));
    t.onAction(pan(10, 16));
    expect(t.onAction(end(17))).toBe(true);
    const released = (t.tick(), group.rotation.y);
    let frames = 0;
    let last = released;
    let moving = true;
    while (moving) {
      now += 16;
      moving = t.tick();
      expect(group.rotation.y).toBeGreaterThanOrEqual(last);
      last = group.rotation.y;
      expect(++frames).toBeLessThan(10_000);
    }
    expect(last).toBeGreaterThan(released);
    expect(t.getTurn().phase).toBe("MANUAL");
    t.pointerDown(BOX / 2, 0);
    expect(t.onAction(pan(50, 100))).toBe(false);
  });

  it("UPT4 reduced motion: the release stops the plaza where the finger left it", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { result, group } = setup();
    const t = result.current;
    t.pointerDown(BOX / 2, BOX / 2);
    t.onAction(pan(10, 0));
    t.onAction(pan(10, 16));
    act(() => void t.onAction(end(17)));
    expect(t.tick()).toBe(false);
    const at = group.rotation.y;
    now += 500;
    expect(t.tick()).toBe(false);
    expect(group.rotation.y).toBe(at);
  });

  it("UPT5 a re-created group (a new canvas) gets the current turn on the next tick", () => {
    const { result } = setup();
    const t = result.current;
    t.pointerDown(BOX / 2, BOX / 2);
    t.onAction(pan(40, 0));
    t.tick();
    const fresh = new Group();
    t.groupRef.current = fresh;
    t.tick();
    expect(fresh.rotation.y).toBeCloseTo(40 / (ZOOM * NEW_YEAR_PLAZA_TURN.orbitDragRadius), 12);
  });
});
