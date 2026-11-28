import { renderHook } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import type { CustomizeViewControl, InteractionMode } from "@/core/interaction";
import { useChristmasHeroView } from "./useChristmasHeroView";

const ROTATE = { type: "ROTATE_KRATHONG", deltaX: 50 } as const;
const PINCH = { type: "PINCH_ZOOM", scale: 1.2 } as const;

function setup(mode: InteractionMode | null) {
  const ref = createRef<CustomizeViewControl>();
  const hook = renderHook(({ m }) => useChristmasHeroView(m, ref), { initialProps: { m: mode } });
  return { ref, ...hook };
}

describe("useChristmasHeroView (MFW-106)", () => {
  it("HK1 CUSTOMIZE drag and pinch change the view", () => {
    const { result } = setup("CUSTOMIZE");
    result.current.handleAction(ROTATE);
    expect(result.current.control.state.yaw).toBeCloseTo(0.5, 12);
    result.current.handleAction(PINCH);
    expect(result.current.control.state.zoom).toBeCloseTo(1.2, 12);
  });

  it("HK2 other modes change nothing", () => {
    for (const mode of ["WORLD_EXPLORE", "RITUAL_RELEASE", null] as const) {
      const { result, unmount } = setup(mode);
      result.current.handleAction(ROTATE);
      result.current.handleAction(PINCH);
      expect({ yaw: result.current.control.state.yaw, zoom: result.current.control.state.zoom }).toEqual({ yaw: 0, zoom: 1 });
      unmount();
    }
  });

  it("HK3 the buttons handle works only in CUSTOMIZE", () => {
    const { result, ref, rerender } = setup("CUSTOMIZE");
    ref.current!.rotate(1);
    ref.current!.zoom(1);
    const { yaw, zoom } = result.current.control.state;
    expect(yaw).toBeGreaterThan(0);
    expect(zoom).toBeGreaterThan(1);
    rerender({ m: "WORLD_EXPLORE" });
    ref.current!.rotate(1);
    ref.current!.zoom(1);
    expect(result.current.control.state).toEqual({ yaw, zoom });
  });

  it("HK4 handleAction and control keep identity across re-renders and mode changes", () => {
    const { result, rerender } = setup("CUSTOMIZE");
    const first = result.current;
    rerender({ m: "WORLD_EXPLORE" });
    rerender({ m: "CUSTOMIZE" });
    expect(result.current.handleAction).toBe(first.handleAction);
    expect(result.current.control).toBe(first.control);
  });
});
