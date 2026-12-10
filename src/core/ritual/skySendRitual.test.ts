// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { createHangMotionState, type HangMotionState } from "@/core/effects/treeHangMotion";
import { skySlots } from "@/core/world/constellationSky";
import type { SkyGhost } from "@/core/world/skySend";
import {
  INITIAL_RITUAL_STATE,
  transitionRitual,
  type RitualEvent,
  type RitualState,
  type SavedRelease,
} from "./ritualStateMachine";
import { nextSkySendMotionEvent } from "./skySendRitual";
import { nextTreeHangRitualEvent } from "./treeHangRitual";

const S = skySlots(NEW_YEAR_SKY);
const slot = S[2];
const other = S[5];
const savedAt = (zoneId: number, coord: SavedRelease["coord"]): SavedRelease => ({
  id: "s1",
  zoneId,
  coord,
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
const fold = (events: RitualEvent[], from: RitualState = INITIAL_RITUAL_STATE) => events.reduce(transitionRitual, from);
const started = () => fold([{ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "send", candidate: slot } }]);
const landed = () => fold([{ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false }], started());
const savedState = (zoneId: number, coord: SavedRelease["coord"]) =>
  fold([{ type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved: savedAt(zoneId, coord) }], landed());
const motion = (patch: Partial<HangMotionState<SkyGhost>>): HangMotionState<SkyGhost> => ({
  ...createHangMotionState<SkyGhost>(),
  attempt: 1,
  slot: { zone: 6, slot },
  ...patch,
});

describe("nextSkySendMotionEvent (MFW-142)", () => {
  it("SFL5 a motion of another attempt falls back to the instant timing", () => {
    const m = createHangMotionState<SkyGhost>();
    for (const r of [INITIAL_RITUAL_STATE, started(), landed(), savedState(6, slot)]) {
      expect(nextSkySendMotionEvent(r, m)).toEqual(nextTreeHangRitualEvent(r));
    }
    expect(nextSkySendMotionEvent(landed(), m)).toEqual({ type: "TOUCHED_DOWN", attempt: 1 });
  });

  it("SFL5 TOUCHED_DOWN only after the motion touched down", () => {
    expect(nextSkySendMotionEvent(landed(), motion({ phase: "flight" }))).toBeNull();
    expect(nextSkySendMotionEvent(landed(), motion({ phase: "swing", touchedDown: true }))).toEqual({ type: "TOUCHED_DOWN", attempt: 1 });
  });

  it("SFL5 SETTLED only at rest on the saved ghost with nothing pending", () => {
    const r = savedState(6, slot);
    expect(nextSkySendMotionEvent(r, motion({ phase: "swing", touchedDown: true }))).toBeNull();
    expect(nextSkySendMotionEvent(r, motion({ phase: "rest", touchedDown: true }))).toEqual({ type: "SETTLED", attempt: 1 });
    expect(nextSkySendMotionEvent(r, motion({ phase: "rest", touchedDown: true, next: { zone: 6, slot: other } }))).toBeNull();
    const moved = savedState(6, other);
    expect(nextSkySendMotionEvent(moved, motion({ phase: "rest", touchedDown: true }))).toBeNull();
    const otherZone = savedState(7, slot);
    expect(nextSkySendMotionEvent(otherZone, motion({ phase: "rest", touchedDown: true }))).toBeNull();
    expect(nextSkySendMotionEvent(otherZone, motion({ phase: "rest", touchedDown: true, slot: { zone: 7, slot } }))).toEqual({
      type: "SETTLED",
      attempt: 1,
    });
  });

  it("SFL5 outside RELEASING there is no event", () => {
    expect(nextSkySendMotionEvent(INITIAL_RITUAL_STATE, motion({ phase: "rest", touchedDown: true }))).toBeNull();
  });
});
