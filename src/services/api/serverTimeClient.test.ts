// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { estimateServerClockOffsetMs } from "@/core/ritual/serverClock";
import { sampleServerClock, syncServerClockOffset } from "./serverTimeClient";

const T0 = Date.parse("2026-12-31T16:58:00.000Z");
const SERVER = "2026-12-31T16:59:00.000Z";
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const clock = (...values: number[]) => {
  const queue = [...values];
  return () => queue.shift() ?? values[values.length - 1];
};

describe("sampleServerClock", () => {
  it("ST1 offset and rtt from one 200", async () => {
    const fetchMock = vi.fn(async () => ok({ now: SERVER }));
    const controller = new AbortController();
    const s = await sampleServerClock({
      fetch: fetchMock as unknown as typeof fetch,
      now: clock(T0, T0 + 200),
      signal: controller.signal,
    });
    expect(s).toEqual({ offsetMs: estimateServerClockOffsetMs(SERVER, T0, T0 + 200), rttMs: 200 });
    expect(fetchMock).toHaveBeenCalledWith("/api/time", {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
    });
    const init = fetchMock.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(init[1]).not.toHaveProperty("body");
    expect(init[1]).not.toHaveProperty("headers");
  });
  it("ST2 non-2xx is null", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 500 }));
    expect(await sampleServerClock({ fetch: f as unknown as typeof fetch })).toBeNull();
  });
  it("ST3 bad bodies are null", async () => {
    for (const body of [{ now: 5 }, { now: "x" }, null, []]) {
      const f = vi.fn(async () => ok(body));
      expect(await sampleServerClock({ fetch: f as unknown as typeof fetch })).toBeNull();
    }
    const f = vi.fn(async () => new Response("<html>", { status: 200 }));
    expect(await sampleServerClock({ fetch: f as unknown as typeof fetch })).toBeNull();
  });
  it("ST4 a rejecting fetch is null", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("offline");
    });
    expect(await sampleServerClock({ fetch: f as unknown as typeof fetch })).toBeNull();
  });
});

describe("syncServerClockOffset", () => {
  it("ST5 three sequential calls, lowest RTT wins", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const f = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return ok({ now: SERVER });
    });
    // sent/received pairs: rtt 300, 50, 200
    const now = clock(0, 300, 1000, 1050, 2000, 2200);
    const offset = await syncServerClockOffset({ fetch: f as unknown as typeof fetch, now });
    expect(f).toHaveBeenCalledTimes(3);
    expect(maxInFlight).toBe(1);
    expect(offset).toBe(estimateServerClockOffsetMs(SERVER, 1000, 1050));
  });
  it("ST5 an aborted signal makes no further calls", async () => {
    const f = vi.fn(async () => ok({ now: SERVER }));
    const controller = new AbortController();
    controller.abort();
    expect(await syncServerClockOffset({ fetch: f as unknown as typeof fetch, signal: controller.signal })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
