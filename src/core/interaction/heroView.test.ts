import { describe, expect, it, vi } from "vitest";
import {
  CUSTOMIZE_ROTATE_STEP_RADIANS,
  CUSTOMIZE_ZOOM_STEP_SCALE,
  PINCH_ZOOM_MAX,
  PINCH_ZOOM_MIN,
  ROTATION_RADIANS_PER_PIXEL,
} from "@/config/interaction.config";
import { createHeroViewControl, HERO_VIEW_REST } from "./heroView";

describe("createHeroViewControl (MFW-106)", () => {
  it("HV1 rotate steps the yaw", () => {
    const c = createHeroViewControl();
    c.rotate(1);
    expect(c.state.yaw).toBeCloseTo(CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
    const d = createHeroViewControl();
    d.rotate(-1);
    d.rotate(-1);
    expect(d.state.yaw).toBeCloseTo(-2 * CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
  });

  it("HV2 zoom steps and clamps", () => {
    const c = createHeroViewControl();
    c.zoom(1);
    expect(c.state.zoom).toBeCloseTo(CUSTOMIZE_ZOOM_STEP_SCALE, 12);
    for (let i = 0; i < 10; i++) c.zoom(1);
    expect(c.state.zoom).toBe(PINCH_ZOOM_MAX);
    for (let i = 0; i < 20; i++) c.zoom(-1);
    expect(c.state.zoom).toBe(PINCH_ZOOM_MIN);
  });

  it("HV3 drag and pinch", () => {
    const c = createHeroViewControl();
    c.drag(50);
    expect(c.state.yaw).toBeCloseTo(50 * ROTATION_RADIANS_PER_PIXEL, 12);
    c.pinch(2);
    expect(c.state.zoom).toBe(PINCH_ZOOM_MAX);
  });

  it("HV4 notifies once per changed mutation with the same state, not when clamped or after unsubscribe", () => {
    const c = createHeroViewControl();
    const listener = vi.fn();
    const off = c.subscribe(listener);
    c.rotate(1);
    c.drag(10);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls.every(([s]) => s === c.state)).toBe(true);
    c.pinch(100);
    expect(listener).toHaveBeenCalledTimes(3);
    c.zoom(1);
    c.pinch(2);
    expect(listener).toHaveBeenCalledTimes(3);
    off();
    c.rotate(1);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("HV5 reset restores the rest view, notifies once and keeps the state object", () => {
    const c = createHeroViewControl();
    const state = c.state;
    c.rotate(1);
    c.zoom(1);
    const listener = vi.fn();
    c.subscribe(listener);
    c.reset();
    expect(listener).toHaveBeenCalledTimes(1);
    expect({ yaw: c.state.yaw, zoom: c.state.zoom }).toEqual(HERO_VIEW_REST);
    expect(c.state).toBe(state);
    c.reset();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
