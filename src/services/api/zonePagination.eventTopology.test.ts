import { createStore } from "zustand/vanilla";
import { describe, expect, it, vi } from "vitest";
import { eventZoneTopology } from "@/config/events/eventWorld.config";
import type { FestivalEventId } from "@/config/events/types";
import { LINEAR_ZONE_ANCHOR, type ZoneTopology } from "@/core/world/riverStretches";
import { INITIAL_WORLD_STATE, type WorldState } from "@/store/useWorldStore";
import { createZonePagination } from "./zonePagination";

/** Routed fetch fake: the directory answers `zoneCount`; every zone is empty. */
function makeFetch(zoneCount: number) {
  const urls: string[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const u = new URL(url, "http://localhost");
    const eventId = u.searchParams.get("event");
    if (u.pathname === "/api/zones") return Response.json({ eventId, zoneCount });
    const zone = Number(u.searchParams.get("zone"));
    return Response.json({ eventId, zoneId: zone, limit: 80, items: [] });
  });
  return { impl: impl as unknown as typeof fetch, urls };
}
const fakeStore = () => createStore<WorldState>()(() => ({ ...INITIAL_WORLD_STATE }));
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("zonePagination per-event topology (MFW-100)", () => {
  it("ZT1 christmas resolves to linear: directory 12 → band 12 with the identity anchor", async () => {
    const f = makeFetch(12);
    const store = fakeStore();
    const p = createZonePagination({ fetch: f.impl, store, topology: eventZoneTopology });
    expect(await p.enterWorld("christmas")).toBe("loaded");
    expect(store.getState()).toMatchObject({ eventId: "christmas", zoneCount: 12, currentZoneId: 12, currentStretchIndex: 12 });
    expect(store.getState().stretchAnchor).toEqual(LINEAR_ZONE_ANCHOR);
  });

  it("ZT2 loy_krathong resolves to ring: anchor {0, N}", async () => {
    const f = makeFetch(5);
    const store = fakeStore();
    const p = createZonePagination({ fetch: f.impl, store, topology: eventZoneTopology });
    expect(await p.enterWorld("loy_krathong")).toBe("loaded");
    expect(store.getState()).toMatchObject({ currentZoneId: 5, currentStretchIndex: 0 });
    expect(store.getState().stretchAnchor).toEqual({ stretchIndex: 0, zoneId: 5 });
  });

  it("ZT3 one instance switches topology across leaveWorld, both ways", async () => {
    const f = makeFetch(4);
    const store = fakeStore();
    const p = createZonePagination({ fetch: f.impl, store, topology: eventZoneTopology });
    p.setStreamRadius(1);
    await p.enterWorld("christmas");
    await flush();
    expect(store.getState().stretchAnchor).toEqual(LINEAR_ZONE_ANCHOR);
    // Linear: jumping past the newest band is a no-op.
    p.jumpBy(1);
    expect(store.getState().currentStretchIndex).toBe(4);
    p.leaveWorld();
    await p.enterWorld("loy_krathong");
    await flush();
    expect(store.getState().stretchAnchor).toEqual({ stretchIndex: 0, zoneId: 4 });
    // Ring: one stretch on wraps to zone 1.
    p.setCurrentStretch(1);
    expect(store.getState().currentZoneId).toBe(1);
    p.leaveWorld();
    await p.enterWorld("christmas");
    await flush();
    expect(store.getState()).toMatchObject({ currentZoneId: 4, currentStretchIndex: 4 });
    expect(store.getState().stretchAnchor).toEqual(LINEAR_ZONE_ANCHOR);
  });

  it("ZT4 an unknown resolved topology is invalid and leaves the store untouched", async () => {
    const f = makeFetch(3);
    const store = fakeStore();
    const before = store.getState();
    const p = createZonePagination({
      fetch: f.impl,
      store,
      topology: (() => "bogus") as unknown as (eventId: FestivalEventId) => ZoneTopology,
    });
    expect(await p.enterWorld("christmas")).toBe("invalid");
    expect(store.getState()).toBe(before);
    expect(f.urls).toEqual([]);
  });
});
