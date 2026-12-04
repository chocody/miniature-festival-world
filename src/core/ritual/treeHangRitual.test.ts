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
import { nextTreeHangRitualEvent } from "./treeHangRitual";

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
