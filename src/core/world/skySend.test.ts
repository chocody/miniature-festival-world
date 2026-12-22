// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { SKY_SEND_DEFAULT_SPOT, SKY_SEND_HUD, SKY_SEND_TAP_TOLERANCE } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY, SKY_MAX_ZONES, SKY_ZONE_HEIGHT } from "@/config/events/newYear.sky.config";
import { skyRigMetrics } from "@/core/camera/skyRig";
import type { PersistableCoord } from "@/core/coordinates/types";
import { INITIAL_RITUAL_STATE, type RitualState, type SavedRelease } from "@/core/ritual/ritualStateMachine";
import type { PublicCreation } from "@/services/api/creationTypes";
import { nearestFreeSkySlot, skyCoordToWorld, skySlotKey, skySlots, skyZoneRect } from "./constellationSky";
import {
  occupiedSkyCoords,
  openSkyZone,
  sameSkyGhost,
  savedSkyGhost,
  sendMeshGhost,
  sendMeshWanted,
  sendView,
  skyDefaultSpot,
  skyFocusY,
  skyGhostKey,
  skySpotPan,
  skyTapGhost,
  writeSkyStarFlightPose,
  type SkySendView,
  type SkyStarPose,
} from "./skySend";

const SKY = NEW_YEAR_SKY;
const S = skySlots(SKY);
// The same metrics as NEW_YEAR_SKY_RIG_METRICS (canvas3d/newYear/newYearCamera.ts), built here so core stays canvas-free.
const M = skyRigMetrics(SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);

function star(id: string, zoneId: number, coord: unknown): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId,
    appearance: { design: "star_classic_01" } as unknown as PublicCreation["appearance"],
    coord: coord as PersistableCoord,
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const slotItems = (zone: number, indices: readonly number[]) => indices.map((i) => star(`z${zone}-${i}`, zone, { ...S[i] }));
const fullZone = (zone: number) => slotItems(zone, S.map((_, i) => i));
const saved = (zoneId: number, coord: unknown, id = "own-1"): SavedRelease => ({
  id,
  zoneId,
  coord: coord as PersistableCoord,
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ritual = (patch: Partial<RitualState>): RitualState => ({ ...INITIAL_RITUAL_STATE, ...patch });

describe("skySend (MFW-141)", () => {
  it("SS1 openSkyZone: free → N; full → virtual N + 1; not streamed / no count / full at max → null; foreign or bad items are free", () => {
    expect(openSkyZone(SKY, 6, { 6: slotItems(6, range(10)) })).toEqual({ zone: 6, virtual: false });
    expect(openSkyZone(SKY, 6, { 6: fullZone(6) })).toEqual({ zone: 7, virtual: true });
    expect(openSkyZone(SKY, 6, { 5: [] })).toBeNull();
    expect(openSkyZone(SKY, null, { 6: [] })).toBeNull();
    expect(openSkyZone(SKY, 0, { 0: [] })).toBeNull();
    expect(openSkyZone(SKY, 6.5, { 6: [] })).toBeNull();
    expect(openSkyZone(SKY, SKY_MAX_ZONES + 1, { [SKY_MAX_ZONES + 1]: [] })).toBeNull();
    expect(openSkyZone(SKY, SKY_MAX_ZONES, { [SKY_MAX_ZONES]: fullZone(SKY_MAX_ZONES) })).toBeNull();
    const mixed = fullZone(6);
    mixed[3] = star("other-zone", 5, { ...S[3] });
    expect(openSkyZone(SKY, 6, { 6: mixed })).toEqual({ zone: 6, virtual: false });
    const bad = fullZone(6);
    bad[4] = star("bad", 6, { mode: "PLANAR_ZONE", u: 2, v: 0.5 });
    expect(openSkyZone(SKY, 6, { 6: bad })).toEqual({ zone: 6, virtual: false });
    expect(occupiedSkyCoords(6, undefined)).toEqual([]);
    expect(occupiedSkyCoords(6, mixed)).toHaveLength(S.length - 1);
  });

  it("SS2 sendView: null keeps the base (same reference); open N holds zone N; virtual N + 1 grows the sky", () => {
    const base = Object.freeze({ zoneCount: 6, zone: 3 });
    expect(sendView(base, null)).toBe(base);
    const held = sendView(base, { zone: 6, virtual: false });
    expect(held).toEqual({ zoneCount: 6, zone: 6 });
    expect(Object.isFrozen(held)).toBe(true);
    expect(sendView(base, { zone: 7, virtual: true })).toEqual({ zoneCount: 7, zone: 7 });
  });

  const LOOK = SKY_SEND_DEFAULT_SPOT;
  /** The view of a phone (all of frameViewSize) and of a 16:10 desktop, held on `zone` of `n`. */
  const viewOf = (kind: "phone" | "desktop", n: number, zone: number, panX = 0): SkySendView => ({
    panX,
    focusY: skyFocusY(M, n, zone),
    halfWidth: kind === "phone" ? 2.5 : 8.96,
    halfHeight: kind === "phone" ? 5.41 : 5.6,
    maxPan: kind === "phone" ? 4 : 0,
    hud: kind === "phone" ? SKY_SEND_HUD.stacked : SKY_SEND_HUD.wide,
  });
  const shown = (view: SkySendView, zone: number, n: number, slot: (typeof S)[number], pan: number) => {
    const at = skyCoordToWorld(SKY, slot, zone, n);
    const [across, down] = [(1 + (at.x - pan) / view.halfWidth) / 2, (1 - (at.y - view.focusY) / view.halfHeight) / 2];
    return across > 0 && across < 1 && down > 0 && down < 1 && !view.hud.some((r) => down < r.bottom && across > r.left && across < r.right);
  };

  it("SS3 skyFocusY: the plaza focus in the newest zone, the zone's middle above it", () => {
    for (const n of [1, 6, 7]) expect(skyFocusY(M, n, n)).toBeCloseTo(NEW_YEAR_SKY_PLAZA_FOCUS_Y, 9);
    const rect = skyZoneRect(SKY, 3, 6);
    expect(skyFocusY(M, 6, 3)).toBeCloseTo(rect.origin.y + SKY_ZONE_HEIGHT / 2, 9);
  });

  it("SS4 skySpotPan: the pan stays when it shows the spot, moves the least when not, null when no pan can", () => {
    const view: SkySendView = { panX: 0.5, focusY: 0, halfWidth: 2.5, halfHeight: 5, maxPan: 4, hud: [{ left: 0.25, right: 0.75, bottom: 0.3 }] };
    expect(skySpotPan(SKY, view, 1, 0, 1)).toBe(0.5);
    expect(skySpotPan(SKY, view, 5.5, 0, 1)).toBe(4);
    expect(skySpotPan(SKY, view, 5.6, 0, 1)).toBeNull();
    expect(skySpotPan(SKY, view, 5, 0, 1)).toBe(3.5);
    expect(skySpotPan(SKY, view, -5, 0, 1)).toBe(-3.5);
    // Under the digits in the middle of the view: it goes to the side.
    const aside = skySpotPan(SKY, view, 0.5, 4.5, 0.4)!;
    const across = (1 + (0.5 - aside) / 2.5) / 2;
    expect(across <= 0.25 || across >= 0.75).toBe(true);
    expect(skySpotPan(SKY, { ...view, maxPan: 0, panX: 0 }, 5, 0, 1)).toBeNull();
  });

  it("SS10 skyDefaultSpot (MFW-178): a free slot, in view and clear of the HUD at its pan; the same for the same roll; null when full", () => {
    const occ = [0, 5, 9, 14, 23, 31, 40, 48].map((i) => S[i]);
    for (const kind of ["phone", "desktop"] as const) {
      for (const [zone, n, virtual] of [[6, 6, false], [1, 1, false], [7, 7, true]] as const) {
        const view = viewOf(kind, n, zone);
        const seen = new Set<string>();
        for (let i = 0; i < 50; i++) {
          const roll = i / 50;
          const spot = skyDefaultSpot(SKY, { zone, virtual }, n, view, occ, roll, LOOK)!;
          const label = `${kind} zone ${zone} roll ${roll}`;
          expect(spot.ghost.zone, label).toBe(zone);
          expect(S, label).toContain(spot.ghost.slot);
          expect(occ, label).not.toContain(spot.ghost.slot);
          expect(Math.abs(spot.panX), label).toBeLessThanOrEqual(view.maxPan);
          expect(shown(view, zone, n, spot.ghost.slot, spot.panX), label).toBe(true);
          expect(skyDefaultSpot(SKY, { zone, virtual }, n, view, occ, roll, LOOK)).toEqual(spot);
          // Never next to a star: at least two tap targets away while the zone is this empty.
          const at = skyCoordToWorld(SKY, spot.ghost.slot, zone, n);
          for (const o of occ) {
            const w = skyCoordToWorld(SKY, o, zone, n);
            expect(Math.hypot(w.x - at.x, w.y - at.y), label).toBeGreaterThan(1.25);
          }
          seen.add(skySlotKey(spot.ghost.slot));
        }
        expect(seen.size, `${kind} zone ${zone}`).toBeGreaterThan(4);
      }
    }
    expect(skyDefaultSpot(SKY, { zone: 6, virtual: false }, 6, viewOf("phone", 6, 6), S, 0.5, LOOK)).toBeNull();
  });

  it("SS11 the last free slot is always offered, on every pan and view", () => {
    for (const kind of ["phone", "desktop"] as const) {
      for (const free of S) {
        const spot = skyDefaultSpot(SKY, { zone: 6, virtual: false }, 6, viewOf(kind, 6, 6), S.filter((s) => s !== free), 0.3, LOOK)!;
        expect(spot.ghost.slot).toBe(free);
      }
    }
  });

  it("SS5 skyTapGhost: a hit on a slot picks it (or the nearest free one); off the zone → null; within the tolerance → a slot", () => {
    const open = { zone: 6, virtual: false } as const;
    const onSlot = skyCoordToWorld(SKY, S[30], 6, 6);
    expect(skyTapGhost(SKY, onSlot, open, 6, [], SKY_SEND_TAP_TOLERANCE)).toEqual({ zone: 6, slot: S[30] });
    expect(skyTapGhost(SKY, onSlot, open, 6, [S[30]], SKY_SEND_TAP_TOLERANCE)).toEqual({
      zone: 6,
      slot: nearestFreeSkySlot(SKY, S[30], [S[30]]),
    });
    const rect = skyZoneRect(SKY, 6, 6);
    const top = rect.origin.y + rect.vAxis.y;
    expect(skyTapGhost(SKY, { x: 0, y: top + 1, z: SKY.planeZ }, open, 6, [], SKY_SEND_TAP_TOLERANCE)).toBeNull();
    const zone5 = skyCoordToWorld(SKY, { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 }, 5, 6);
    expect(skyTapGhost(SKY, zone5, open, 6, [], SKY_SEND_TAP_TOLERANCE)).toBeNull();
    const pastLeft = { x: rect.origin.x - SKY_SEND_TAP_TOLERANCE / 2, y: rect.origin.y + 1, z: SKY.planeZ };
    expect(skyTapGhost(SKY, pastLeft, open, 6, [], SKY_SEND_TAP_TOLERANCE)).not.toBeNull();
  });

  it("SS6 skyGhostKey = zone | slot key", () => {
    expect(skyGhostKey({ zone: 6, slot: S[11] })).toBe(`6|${skySlotKey(S[11])}`);
  });

  it("SS7 sendMeshGhost per mode and phase", () => {
    const ghost = { zone: 6, slot: S[11] };
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "IDLE" }), ghost, 6, 6, {})).toBe(ghost);
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "IDLE" }), null, 6, 6, {})).toBeNull();
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASING", landing: S[4] }), ghost, 6, 6, {})).toEqual({ zone: 6, slot: S[4] });
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASING", landing: S[4] }), ghost, null, 6, {})).toBeNull();
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASING", landing: null }), ghost, 6, 6, {})).toBeNull();
    const treeSlot = { mode: "CYLINDRICAL_SURFACE", tierId: 0, angleDeg: 0, heightRatio: 0.5 } as const;
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASING", landing: treeSlot }), ghost, 6, 6, {})).toBeNull();
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASED", landing: S[4] }), ghost, 6, 6, {})).toBeNull();
    expect(sendMeshGhost("WORLD_EXPLORE", ritual({ phase: "IDLE" }), ghost, 6, 6, {})).toBeNull();
    expect(sendMeshGhost(null, ritual({ phase: "IDLE" }), ghost, 6, 6, {})).toBeNull();
  });

  it("SS9 pure: no three, no frame hook", () => {
    const src = readFileSync(join(process.cwd(), "src/core/world/skySend.ts"), "utf8");
    expect(src).not.toMatch(/from "three"/);
    expect(src).not.toMatch(/useFrame/);
  });

  it("SFL2 sameSkyGhost and savedSkyGhost", () => {
    const g = { zone: 6, slot: S[4] };
    expect(sameSkyGhost(null, g)).toBe(false);
    expect(sameSkyGhost(g, null)).toBe(false);
    expect(sameSkyGhost(null, null)).toBe(false);
    expect(sameSkyGhost(g, g)).toBe(true);
    expect(sameSkyGhost(g, { zone: 6, slot: { ...S[4], u: S[4].u + 1e-12 } })).toBe(true);
    expect(sameSkyGhost(g, { zone: 7, slot: S[4] })).toBe(false);
    expect(sameSkyGhost(g, { zone: 6, slot: S[5] })).toBe(false);
    expect(savedSkyGhost(null)).toBeNull();
    const river = { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0, speedFactor: 1, lateralOffset: 0 };
    const tree = { mode: "CYLINDRICAL_SURFACE", tierId: 0, angleDeg: 0, heightRatio: 0.5 };
    expect(savedSkyGhost(saved(7, river))).toBeNull();
    expect(savedSkyGhost(saved(7, tree))).toBeNull();
    expect(savedSkyGhost(saved(0, S[4]), SKY.maxZones)).toBeNull();
    expect(savedSkyGhost(saved(2.5, S[4]), SKY.maxZones)).toBeNull();
    expect(savedSkyGhost(saved(SKY.maxZones + 1, S[4]), SKY.maxZones)).toBeNull();
    expect(savedSkyGhost(saved(7, S[4]), SKY.maxZones)).toEqual({ zone: 7, slot: S[4] });
  });

  it("SFL3 sendMeshGhost follows the saved slot; WORLD_EXPLORE stops once the stream has it; sendMeshWanted", () => {
    const releasing = ritual({ phase: "RELEASING", landing: S[4], saved: saved(7, S[2]) });
    expect(sendMeshGhost("RITUAL_RELEASE", releasing, null, 6, 7, {})).toEqual({ zone: 7, slot: S[2] });
    expect(sendMeshGhost("RITUAL_RELEASE", releasing, null, 6, 6, {})).toBeNull();
    const released = ritual({ phase: "RELEASED", saved: saved(6, S[3]) });
    expect(sendMeshGhost("RITUAL_RELEASE", released, null, 6, 6, {})).toEqual({ zone: 6, slot: S[3] });
    expect(sendMeshGhost("RITUAL_RELEASE", ritual({ phase: "RELEASING", landing: S[4] }), null, 7, 6, {})).toBeNull();
    expect(sendMeshGhost("WORLD_EXPLORE", released, null, null, 6, {})).toEqual({ zone: 6, slot: S[3] });
    expect(sendMeshGhost("WORLD_EXPLORE", released, null, null, 6, { 6: [star("other", 6, S[1])] })).toEqual({ zone: 6, slot: S[3] });
    expect(sendMeshGhost("WORLD_EXPLORE", released, null, null, 6, { 6: [star("own-1", 6, S[3])] })).toBeNull();
    expect(sendMeshGhost("WORLD_EXPLORE", released, null, null, 5, {})).toBeNull();
    expect(sendMeshGhost("CUSTOMIZE", released, null, null, 6, {})).toBeNull();
    expect(sendMeshWanted("RITUAL_RELEASE", ritual({ phase: "IDLE" }), 6, {})).toBe(true);
    expect(sendMeshWanted("WORLD_EXPLORE", ritual({ phase: "IDLE" }), 6, {})).toBe(false);
    expect(sendMeshWanted("WORLD_EXPLORE", released, 6, {})).toBe(true);
    expect(sendMeshWanted("WORLD_EXPLORE", released, 6, { 6: [star("own-1", 6, S[3])] })).toBe(false);
    expect(sendMeshWanted(null, released, 6, {})).toBe(false);
  });

  it("SFL4 writeSkyStarFlightPose: rest, rise, move blend, hop and twinkle", () => {
    const at = { x: 1, y: 5, z: -4 };
    const out: SkyStarPose = { x: 0, y: 0, z: 0, scale: 0 };
    const f = (p: object) => ({ from: null, blend: 1, out: 0, up: 0, swingRad: 0, arrived: false, animating: true, ...p });
    expect(writeSkyStarFlightPose(out, at, null, 0, null, 2)).toBe(out);
    expect(out).toEqual({ x: 1, y: 5, z: -4, scale: 2 });
    writeSkyStarFlightPose(out, at, null, 0, f({ out: 1 }), 2);
    expect(out).toEqual({ x: 1, y: 0, z: -4, scale: 2 });
    writeSkyStarFlightPose(out, at, null, 0, f({ out: 0.5 }), 2);
    expect(out.y).toBeCloseTo(2.5, 12);
    writeSkyStarFlightPose(out, at, { x: -1, y: 3, z: -4 }, 0, f({ blend: 0.5, up: 0.3 }), 2);
    expect(out.x).toBeCloseTo(0, 12);
    expect(out.y).toBeCloseTo(4.3, 12);
    expect(out.z).toBeCloseTo(-4, 12);
    writeSkyStarFlightPose(out, at, null, 0, f({ swingRad: 0.35 }), 2);
    expect(out.scale).toBeCloseTo(2 * 1.35, 12);
  });
});
