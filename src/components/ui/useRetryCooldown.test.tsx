import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRetryCooldown } from "./useRetryCooldown";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useRetryCooldown (MFW-121)", () => {
  it("UC1 null is not waiting", () => {
    expect(renderHook(() => useRetryCooldown(null)).result.current).toBe(false);
  });
  it("UC2 waits until the deadline", () => {
    const until = Date.now() + 1000;
    const { result } = renderHook(() => useRetryCooldown(until));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(999));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(false);
  });
  it("UC3 a past deadline ends at once", () => {
    const until = Date.now() - 5000;
    const { result } = renderHook(() => useRetryCooldown(until));
    act(() => vi.advanceTimersByTime(0));
    expect(result.current).toBe(false);
  });
  it("UC4 unmount clears the timer", () => {
    const until = Date.now() + 1000;
    const { unmount } = renderHook(() => useRetryCooldown(until));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
