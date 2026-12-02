// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { skySlots } from "@/core/world/constellationSky";
import { slotsOfBand } from "@/core/world/growingTree";
import {
  INITIAL_RITUAL_STATE,
  isRitualBumped,
  isRiverSpot,
  isSkySlot,
  isTreeSlot,
  transitionRitual,
  type SavedRelease,
} from "./ritualStateMachine";

const SLOT = skySlots(NEW_YEAR_SKY)[0];
const SLOT2 = skySlots(NEW_YEAR_SKY)[1];
const TREE = slotsOfBand(CHRISTMAS_TREE, 1)[0];
const SPOT = { laneId: 1, progress: 0.4, lateralOffset: 0.2 };

describe("ritual state machine, sky slots", () => {
  it("RS1: the guards tell the three spots apart", () => {
    expect(isSkySlot(SLOT)).toBe(true);
    expect(isSkySlot(SPOT)).toBe(false);
    expect(isSkySlot(TREE)).toBe(false);
    expect(isRiverSpot(SPOT)).toBe(true);
    expect(isRiverSpot(SLOT)).toBe(false);
    expect(isRiverSpot(TREE)).toBe(false);
    expect(isTreeSlot(SLOT)).toBe(false);
  });

  it("RS2: send origin, sky landing and a server move", () => {
    const s = transitionRitual(INITIAL_RITUAL_STATE, {
      type: "RELEASE_STARTED",
      attempt: 1,
      origin: { kind: "send", candidate: SLOT },
    });
    expect(s.origin).toEqual({ kind: "send", candidate: SLOT });
    const l = transitionRitual(s, { type: "LANDING_RESOLVED", attempt: 1, landing: SLOT2, collided: false });
    expect(l.landing).toBe(SLOT2);
    const saved: SavedRelease = {
      id: "id-1",
      zoneId: 1,
      coord: { mode: "PLANAR_ZONE", u: SLOT2.u, v: SLOT2.v },
      createdAtMs: 1000,
      serverClockOffsetMs: 0,
      movedByServer: true,
    };
    expect(isRitualBumped(transitionRitual(l, { type: "SAVED", attempt: 1, saved }))).toBe(true);
  });

  it("RS3: DROP_REJECTED with the sky hint", () => {
    const a = transitionRitual(INITIAL_RITUAL_STATE, { type: "DROP_REJECTED", hint: "FLICK_TO_SKY" });
    expect(a.hint).toBe("FLICK_TO_SKY");
    expect(a.error).toBeNull();
    expect(transitionRitual(a, { type: "DROP_REJECTED", hint: "FLICK_TO_SKY" })).toBe(a);
    const r = transitionRitual(INITIAL_RITUAL_STATE, {
      type: "RELEASE_STARTED",
      attempt: 1,
      origin: { kind: "pier" },
    });
    expect(transitionRitual(r, { type: "DROP_REJECTED", hint: "FLICK_TO_SKY" })).toBe(r);
  });
});
