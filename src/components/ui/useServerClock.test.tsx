import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { estimateServerClockOffsetMs } from "@/core/ritual/serverClock";
import { useServerClock } from "./useServerClock";

const SERVER = "2026-12-31T16:59:00.000Z";
const ok = () => new Response(JSON.stringify({ now: SERVER }), { status: 200 });
const fail = () => new Response("{}", { status: 500 });

/** Scripted clock: each call to `now` returns the next value. */
function scripted(values: number[]) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}
const setVisibility = (v: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });

afterEach(() => setVisibility("visible"));

describe("useServerClock", () => {
  it("UC1 starts at the device clock", () => {
    const f = vi.fn(() => new Promise<Response>(() => {}));
    const { result } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch }));
    expect(result.current).toEqual({ offsetMs: 0, synced: false });
  });

  it("UC2 three samples, lowest RTT offset, synced", async () => {
    const f = vi.fn(async () => ok());
    // rtt 300, 50, 200
    const now = scripted([0, 300, 1000, 1050, 2000, 2200]);
    const { result } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch, now }));
    await waitFor(() => expect(result.current.synced).toBe(true));
    expect(f).toHaveBeenCalledTimes(3);
    expect(result.current.offsetMs).toBe(estimateServerClockOffsetMs(SERVER, 1000, 1050));
  });

  it("UC3 all failures stay at 0, unsynced", async () => {
    const f = vi.fn(async () => fail());
    renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(3));
    await act(async () => {
      await Promise.resolve();
    });
    const { result } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch }));
    expect(result.current).toEqual({ offsetMs: 0, synced: false });
  });

  it("UC4 visible re-syncs, hidden does not", async () => {
    const f = vi.fn(async () => ok());
    const { result } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch, now: scripted([0, 100]) }));
    await waitFor(() => expect(result.current.synced).toBe(true));
    expect(f).toHaveBeenCalledTimes(3);
    setVisibility("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(f).toHaveBeenCalledTimes(3);
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(6));
  });

  it("UC5 a failed re-sync keeps the previous offset", async () => {
    let healthy = true;
    const f = vi.fn(async () => (healthy ? ok() : fail()));
    const { result } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch, now: scripted([0, 100]) }));
    await waitFor(() => expect(result.current.synced).toBe(true));
    const before = result.current;
    healthy = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(6));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual(before);
  });

  it("UC6 unmount stops everything", async () => {
    let release: (r: Response) => void = () => {};
    const f = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          release = resolve;
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = renderHook(() => useServerClock({ fetch: f as unknown as typeof fetch }));
    expect(f).toHaveBeenCalledTimes(1);
    unmount();
    document.dispatchEvent(new Event("visibilitychange"));
    release(ok());
    await act(async () => {
      await Promise.resolve();
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
