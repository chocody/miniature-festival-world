import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyCreationEntry } from "@/services/auth/myCreationsVault";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { useOwnedBands } from "./useOwnedBands";

const entry = (zoneId: number): MyCreationEntry => ({
  id: `00000000-0000-4000-8000-${String(zoneId).padStart(12, "0")}`,
  eventId: "christmas",
  zoneId,
  createdAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
});
const makeVault = (zones: number[]) => {
  const unsubscribe = vi.fn();
  let listener: () => void = () => {};
  const vault = {
    list: vi.fn(() => zones.map(entry)),
    subscribe: vi.fn((l: () => void) => {
      listener = l;
      return unsubscribe;
    }),
  };
  return { vault, unsubscribe, fire: () => listener() };
};

beforeEach(() => {
  useWorldStore.setState({ ...INITIAL_WORLD_STATE, eventId: "christmas" }, true);
});
afterEach(cleanup);

describe("useOwnedBands (MFW-110)", () => {
  it("OB1 sorted, de-duplicated zone ids; list gets the event and now()", () => {
    const { vault } = makeVault([9, 3, 3]);
    const now = () => 1234;
    const { result } = renderHook(() => useOwnedBands(vault, now));
    expect(result.current).toEqual([3, 9]);
    expect(vault.list).toHaveBeenCalledWith("christmas", 1234);
  });

  it("OB2 the subscription refreshes; an unchanged list keeps the reference", () => {
    const { vault, fire } = makeVault([3]);
    const { result } = renderHook(() => useOwnedBands(vault));
    const first = result.current;
    act(() => fire());
    expect(result.current).toBe(first);
    vault.list.mockReturnValue([entry(3), entry(7)]);
    act(() => fire());
    expect(result.current).toEqual([3, 7]);
  });

  it("OB3 no event or a throwing vault gives []", () => {
    useWorldStore.setState({ eventId: null });
    const { vault } = makeVault([3]);
    const a = renderHook(() => useOwnedBands(vault));
    expect(a.result.current).toEqual([]);
    expect(vault.list).not.toHaveBeenCalled();
    a.unmount();
    useWorldStore.setState({ eventId: "christmas" });
    const bad = {
      list: vi.fn(() => {
        throw new Error("no storage");
      }),
      subscribe: vi.fn(() => () => {}),
    };
    const b = renderHook(() => useOwnedBands(bad));
    expect(b.result.current).toEqual([]);
  });

  it("OB4 unmount unsubscribes", () => {
    const { vault, unsubscribe } = makeVault([3]);
    const { unmount } = renderHook(() => useOwnedBands(vault));
    expect(unsubscribe).not.toHaveBeenCalled();
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
