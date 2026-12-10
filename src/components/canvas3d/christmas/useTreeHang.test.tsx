import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import {
  INITIAL_RITUAL_STATE,
  transitionRitual,
  type RitualPhase,
  type RitualState,
  type SavedRelease,
  type TreeSlot,
} from "@/core/ritual/ritualStateMachine";
import { slotsOfBand } from "@/core/world/growingTree";
import type { PublicCreation } from "@/services/api/creationTypes";
import { hangMeshSlot, hangMeshWanted, useOpenHangBand } from "./useTreeHang";

const TREE = CHRISTMAS_TREE;
const item = (id: string, band: number, coord: TreeSlot): PublicCreation => ({
  id,
  eventId: "christmas",
  zoneId: band,
  appearance: { design: "ball_01" },
  coord: { ...coord },
  publicWishText: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  expiresAt: "2027-01-20T00:00:00.000Z",
  displayName: null,
});
const fullBand = (band: number) => slotsOfBand(TREE, band).map((c, i) => item(`f${band}-${i}`, band, c));

function released(landing: TreeSlot, savedCoord: TreeSlot, zoneId: number): RitualState {
  const saved: SavedRelease = { id: "own", zoneId, coord: { ...savedCoord }, createdAtMs: 0, serverClockOffsetMs: 0, movedByServer: true };
  return [
    { type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: landing } } as const,
    { type: "LANDING_RESOLVED", attempt: 1, landing, collided: false } as const,
    { type: "TOUCHED_DOWN", attempt: 1 } as const,
    { type: "SAVED", attempt: 1, saved } as const,
  ].reduce(transitionRitual, INITIAL_RITUAL_STATE);
}

describe("hangMeshSlot / hangMeshWanted (MFW-107 fix round)", () => {
  const band3 = slotsOfBand(TREE, 3)[0];
  const band4 = slotsOfBand(TREE, 4)[0];

  it("HK1 a saved or landing slot on a band the display does not draw (server moved it to N + 1) → null", () => {
    const moved = released(band3, band4, 4);
    expect(moved.phase).toBe("RELEASING");
    expect(hangMeshSlot("RITUAL_RELEASE", moved, null, 3, {})).toBeNull();
    expect(hangMeshSlot("RITUAL_RELEASE", moved, null, 4, {})).toEqual(band4);
    expect(hangMeshSlot("WORLD_EXPLORE", moved, null, 3, {})).toBeNull();
    const landingOnly = transitionRitual(
      transitionRitual(INITIAL_RITUAL_STATE, { type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: band4 } }),
      { type: "LANDING_RESOLVED", attempt: 1, landing: band4, collided: false },
    );
    expect(hangMeshSlot("RITUAL_RELEASE", landingOnly, null, 3, {})).toBeNull();
    expect(hangMeshSlot("RITUAL_RELEASE", landingOnly, null, 4, {})).toEqual(band4);
  });

  it("HK2 (perf) the mesh mounts in RITUAL_RELEASE, or in WORLD_EXPLORE only for an own ornament not yet streamed", () => {
    expect(hangMeshWanted("RITUAL_RELEASE", INITIAL_RITUAL_STATE, 3, {})).toBe(true);
    expect(hangMeshWanted("WORLD_EXPLORE", INITIAL_RITUAL_STATE, 3, {})).toBe(false);
    expect(hangMeshWanted(null, INITIAL_RITUAL_STATE, 3, {})).toBe(false);
    expect(hangMeshWanted("CUSTOMIZE", released(band3, band3, 3), 3, {})).toBe(false);
    const own = released(band3, band3, 3);
    expect(hangMeshWanted("WORLD_EXPLORE", own, 3, { 3: [] })).toBe(true);
    expect(hangMeshWanted("WORLD_EXPLORE", own, 3, { 3: [{ ...item("own", 3, band3) }] })).toBe(false);
  });
});

describe("useOpenHangBand (MFW-107 fix round)", () => {
  it("HK3 mid-release the band is frozen: band 3 filling up does not flip it to a virtual band 4; IDLE again does", () => {
    type P = { streamed: Record<number, readonly PublicCreation[]>; phase: RitualPhase };
    const { result, rerender } = renderHook(({ streamed, phase }: P) => useOpenHangBand("RITUAL_RELEASE", 3, streamed, phase), {
      initialProps: { streamed: { 3: [] }, phase: "IDLE" } as P,
    });
    expect(result.current).toEqual({ band: 3, virtual: false });
    rerender({ streamed: { 3: [] }, phase: "RELEASING" });
    expect(result.current).toEqual({ band: 3, virtual: false });
    rerender({ streamed: { 3: fullBand(3) }, phase: "RELEASING" });
    expect(result.current).toEqual({ band: 3, virtual: false });
    rerender({ streamed: {}, phase: "RELEASED" });
    expect(result.current).toEqual({ band: 3, virtual: false });
    rerender({ streamed: { 3: fullBand(3) }, phase: "IDLE" });
    expect(result.current).toEqual({ band: 4, virtual: true });
  });

  it("HK4 null outside RITUAL_RELEASE, and while band N is not loaded in IDLE", () => {
    const { result, rerender } = renderHook(
      ({ mode, streamed }: { mode: "RITUAL_RELEASE" | "WORLD_EXPLORE"; streamed: Record<number, readonly PublicCreation[]> }) =>
        useOpenHangBand(mode, 3, streamed, "IDLE"),
      { initialProps: { mode: "WORLD_EXPLORE" as const, streamed: { 3: [] } } as { mode: "RITUAL_RELEASE" | "WORLD_EXPLORE"; streamed: Record<number, readonly PublicCreation[]> } },
    );
    expect(result.current).toBeNull();
    rerender({ mode: "RITUAL_RELEASE", streamed: {} });
    expect(result.current).toBeNull();
  });
});

describe("useOpenHangBand follows a server-moved save (MFW-108)", () => {
  type P = { phase: RitualPhase; saved: number | null; count?: number };
  const STREAMED: Record<number, readonly PublicCreation[]> = { 2: [], 3: [] };
  const hook = (initial: P) =>
    renderHook(({ phase, saved, count }: P) => useOpenHangBand("RITUAL_RELEASE", count ?? 3, STREAMED, phase, saved), {
      initialProps: initial,
    });

  it("HK5 RELEASING on kept band 3, saved zone 4 → {4, virtual} with a stable identity; saved zone 3 → the kept band", () => {
    const { result, rerender } = hook({ phase: "IDLE", saved: null });
    const kept = result.current;
    expect(kept).toEqual({ band: 3, virtual: false });
    rerender({ phase: "RELEASING", saved: 4 });
    const moved = result.current;
    expect(moved).toEqual({ band: 4, virtual: true });
    rerender({ phase: "RELEASING", saved: 4 });
    expect(result.current).toBe(moved);
    rerender({ phase: "RELEASING", saved: 3 });
    expect(result.current).toBe(kept);
  });

  it("HK6 saved zone 2 with store count 3 → {2, not virtual}; IDLE or a zone outside [1, maxBands] is ignored", () => {
    const { result, rerender } = hook({ phase: "IDLE", saved: null });
    rerender({ phase: "RELEASING", saved: 2 });
    expect(result.current).toEqual({ band: 2, virtual: false });
    rerender({ phase: "IDLE", saved: 4 });
    expect(result.current).toEqual({ band: 3, virtual: false });
    for (const bad of [0, -1, TREE.maxBands + 1, 2.5]) {
      rerender({ phase: "RELEASING", saved: bad });
      expect(result.current, String(bad)).toEqual({ band: 3, virtual: false });
    }
  });
});
