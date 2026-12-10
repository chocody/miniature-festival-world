// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { slotsOfBand } from "@/core/world/growingTree";
import {
  INITIAL_RITUAL_STATE,
  transitionRitual,
  type RitualEvent,
  type RitualState,
  type SavedRelease,
} from "./ritualStateMachine";
import { createHangMotionState, type HangMotionState } from "@/core/effects/treeHangMotion";
import { nextTreeHangMotionEvent, nextTreeHangRitualEvent } from "./treeHangRitual";

const slot = slotsOfBand(CHRISTMAS_TREE, 3)[0];
const saved: SavedRelease = Object.freeze({
  id: "c1",
  zoneId: 3,
  coord: { ...slot },
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
const fold = (events: RitualEvent[], from: RitualState = INITIAL_RITUAL_STATE) => events.reduce(transitionRitual, from);
const started = () => fold([{ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: slot } }]);

describe("nextTreeHangRitualEvent (MFW-107)", () => {
  it("HR1 RELEASING with a landing, not touched down → TOUCHED_DOWN", () => {
    const s = fold([{ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false }], started());
    expect(nextTreeHangRitualEvent(s)).toEqual({ type: "TOUCHED_DOWN", attempt: 1 });
  });

  it("HR2 RELEASING, touched down and saved → SETTLED", () => {
    const s = fold(
      [
        { type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false },
        { type: "TOUCHED_DOWN", attempt: 1 },
        { type: "SAVED", attempt: 1, saved },
      ],
      started(),
    );
    expect(nextTreeHangRitualEvent(s)).toEqual({ type: "SETTLED", attempt: 1 });
  });

  it("HR3 IDLE, RELEASED, a null landing or touched down without a save → null", () => {
    expect(nextTreeHangRitualEvent(INITIAL_RITUAL_STATE)).toBeNull();
    expect(nextTreeHangRitualEvent(started())).toBeNull();
    const touched = fold(
      [
        { type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false },
        { type: "TOUCHED_DOWN", attempt: 1 },
      ],
      started(),
    );
    expect(nextTreeHangRitualEvent(touched)).toBeNull();
    const released = fold([{ type: "SAVED", attempt: 1, saved }, { type: "SETTLED", attempt: 1 }], touched);
    expect(released.phase).toBe("RELEASED");
    expect(nextTreeHangRitualEvent(released)).toBeNull();
  });

  it("HR4 folding the hang ritual with the next events ends RELEASED (never instant)", () => {
    let s = started();
    const step = () => {
      const e = nextTreeHangRitualEvent(s);
      if (e) s = transitionRitual(s, e);
    };
    s = transitionRitual(s, { type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false });
    step();
    expect(s.touchedDown).toBe(true);
    s = transitionRitual(s, { type: "SAVED", attempt: 1, saved });
    step();
    expect(s.phase).toBe("RELEASED");
    expect(s.instant).toBe(false);
  });
});

describe("nextTreeHangMotionEvent (MFW-108)", () => {
  const other = slotsOfBand(CHRISTMAS_TREE, 3)[1];
  const landed = () => fold([{ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false }], started());
  const motion = (patch: Partial<HangMotionState>): HangMotionState => ({ ...createHangMotionState(), attempt: 1, slot, ...patch });

  it("HR5 a motion of another attempt → the instant timing", () => {
    const states = [
      INITIAL_RITUAL_STATE,
      started(),
      landed(),
      fold([{ type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved }], landed()),
    ];
    const m = createHangMotionState();
    for (const r of states) expect(nextTreeHangMotionEvent(r, m)).toEqual(nextTreeHangRitualEvent(r));
    expect(nextTreeHangMotionEvent(landed(), m)).toEqual({ type: "TOUCHED_DOWN", attempt: 1 });
  });

  it("HR6 the motion touched down, the ritual not → TOUCHED_DOWN; still flying → null", () => {
    expect(nextTreeHangMotionEvent(landed(), motion({ phase: "swing", touchedDown: true }))).toEqual({ type: "TOUCHED_DOWN", attempt: 1 });
    expect(nextTreeHangMotionEvent(landed(), motion({ phase: "flight" }))).toBeNull();
  });

  it("HR7 saved: swinging → null; at rest on the saved slot → SETTLED", () => {
    const r = fold([{ type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved }], landed());
    expect(nextTreeHangMotionEvent(r, motion({ phase: "swing", touchedDown: true }))).toBeNull();
    expect(nextTreeHangMotionEvent(r, motion({ phase: "rest", touchedDown: true }))).toEqual({ type: "SETTLED", attempt: 1 });
  });

  it("HR8 at rest on the landing with another saved slot, or a pending move → null", () => {
    const moved: SavedRelease = Object.freeze({ ...saved, coord: { ...other }, movedByServer: true });
    const r = fold([{ type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved: moved }], landed());
    expect(nextTreeHangMotionEvent(r, motion({ phase: "rest", touchedDown: true }))).toBeNull();
    const r2 = fold([{ type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved }], landed());
    expect(nextTreeHangMotionEvent(r2, motion({ phase: "rest", touchedDown: true, next: other }))).toBeNull();
  });
});
