// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { SKY_SEND_TAP_TOLERANCE } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY, SKY_BASE_Y, SKY_MAX_ZONES, SKY_ZONE_HEIGHT } from "@/config/events/newYear.sky.config";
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
  skyCentreGhost,
  skyGhostKey,
  skyTapGhost,
  skyViewCentreCoord,
  writeSkyStarFlightPose,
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

  it("SS3 skyViewCentreCoord: the held focus of the zone, u from the pan", () => {
    const v0 = (NEW_YEAR_SKY_PLAZA_FOCUS_Y - SKY_BASE_Y) / SKY_ZONE_HEIGHT;
    const c = skyViewCentreCoord(SKY, M, 6, 6, 0);
    expect(c.mode).toBe("PLANAR_ZONE");
    expect(c.u).toBeCloseTo(0.5, 12);
    expect(Math.abs(c.v - v0)).toBeLessThan(1e-12);
    const c7 = skyViewCentreCoord(SKY, M, 7, 7, 0);
    expect(c7.u).toBeCloseTo(0.5, 12);
    expect(Math.abs(c7.v - v0)).toBeLessThan(1e-12);
    expect(Math.abs(skyViewCentreCoord(SKY, M, 6, 3, 0).v - 0.5)).toBeLessThan(1e-12);
    expect(Math.abs(skyViewCentreCoord(SKY, M, 6, 6, 1.55).u - 0.75)).toBeLessThan(1e-12);
    expect(() => skyViewCentreCoord(SKY, M, 6, 7, 0)).toThrow(RangeError);
  });

  it("SS4 skyCentreGhost: the free slot nearest the centre; the next one when taken; null when full", () => {
    expect(skyCentreGhost(SKY, M, { zone: 6, virtual: false }, 6, 0, [])).toEqual({ zone: 6, slot: S[11] });
    expect(skyCentreGhost(SKY, M, { zone: 6, virtual: false }, 6, 0, [S[11]])).toEqual({ zone: 6, slot: S[20] });
    expect(skyCentreGhost(SKY, M, { zone: 7, virtual: true }, 7, 0, [])).toEqual({ zone: 7, slot: S[11] });
    expect(skyCentreGhost(SKY, M, { zone: 6, virtual: false }, 6, 0, S)).toBeNull();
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
