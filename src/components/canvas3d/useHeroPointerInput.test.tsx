import { renderHook } from "@testing-library/react";
import type { PointerEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { useHeroPointerInput } from "./useHeroPointerInput";

function target() {
  return { setPointerCapture: vi.fn(), hasPointerCapture: vi.fn(() => true), releasePointerCapture: vi.fn() };
}

function ev(t: ReturnType<typeof target>, x: number, time: number, pointerId = 1) {
  return { pointerId, clientX: x, clientY: 0, timeStamp: time, currentTarget: t } as unknown as PointerEvent<HTMLElement>;
}

function setup(mode: InteractionMode | null) {
  const onAction = vi.fn<(a: InteractionAction) => void>();
  const hook = renderHook(({ m }) => useHeroPointerInput(m, onAction), { initialProps: { m: mode } });
  return { onAction, ...hook };
}

describe("useHeroPointerInput (MFW-140)", () => {
  it("PI1 in CUSTOMIZE a drag emits ROTATE_KRATHONG with a positive deltaX and captures the pointer", () => {
    const { onAction, result } = setup("CUSTOMIZE");
    const t = target();
    result.current.onPointerDown(ev(t, 100, 0));
    result.current.onPointerMove(ev(t, 130, 16));
    result.current.onPointerMove(ev(t, 160, 32));
    expect(t.setPointerCapture).toHaveBeenCalledWith(1);
    const rotates = onAction.mock.calls.map(([a]) => a).filter((a) => a.type === "ROTATE_KRATHONG");
    expect(rotates.length).toBeGreaterThan(0);
    for (const a of rotates) expect((a as { deltaX: number }).deltaX).toBeGreaterThan(0);
  });

  it("PI2 a null mode emits nothing and captures nothing", () => {
    const { onAction, result } = setup(null);
    const t = target();
    result.current.onPointerDown(ev(t, 100, 0));
    result.current.onPointerMove(ev(t, 160, 16));
    result.current.onPointerUp(ev(t, 160, 32));
    expect(onAction).not.toHaveBeenCalled();
    expect(t.setPointerCapture).not.toHaveBeenCalled();
  });

  it("PI3 after the mode changes to WORLD_EXPLORE a new gesture does not rotate", () => {
    const { onAction, result, rerender } = setup("CUSTOMIZE");
    rerender({ m: "WORLD_EXPLORE" });
    const t = target();
    result.current.onPointerDown(ev(t, 100, 0));
    result.current.onPointerMove(ev(t, 160, 16));
    result.current.onPointerUp(ev(t, 160, 32));
    expect(onAction.mock.calls.some(([a]) => a.type === "ROTATE_KRATHONG")).toBe(false);
  });

  it("PI4 cancel releases the pointer capture", () => {
    const { result } = setup("CUSTOMIZE");
    const t = target();
    result.current.onPointerDown(ev(t, 100, 0));
    result.current.onPointerCancel(ev(t, 100, 16));
    expect(t.releasePointerCapture).toHaveBeenCalledWith(1);
  });

  it("PI5 the handlers keep their identity and call the latest onAction", () => {
    const first = vi.fn();
    const second = vi.fn();
    const hook = renderHook(({ cb }) => useHeroPointerInput("CUSTOMIZE", cb), { initialProps: { cb: first } });
    const handlers = hook.result.current;
    hook.rerender({ cb: second });
    expect(hook.result.current).toBe(handlers);
    const t = target();
    handlers.onPointerDown(ev(t, 100, 0));
    handlers.onPointerMove(ev(t, 200, 16));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
  });
});
