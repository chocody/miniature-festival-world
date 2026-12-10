import { sameTreeSlot, type HangMotionState } from "@/core/effects/treeHangMotion";
import type { RitualEvent, RitualState } from "./ritualStateMachine";

/*
 * MFW-107 (backlog 16.21) / MFW-108 (16.22): the timing of the tree hang ritual. 16.22 owns the timing now: the ornament touches
 * down when its flight ends and settles when it rests on the saved slot (nextTreeHangMotionEvent). nextTreeHangRitualEvent is the
 * instant timing (touch down as soon as the slot is known, settle as soon as the server saved it), kept for an attempt the scene
 * draws nothing for. No SKIP_ANIMATION, which would latch `instant` for later rituals. Import by path (not from the `@/core/ritual`
 * barrel).
 */
export function nextTreeHangRitualEvent(r: RitualState): RitualEvent | null {
  if (r.phase !== "RELEASING") return null;
  if (r.landing !== null && !r.touchedDown) return { type: "TOUCHED_DOWN", attempt: r.attempt };
  if (r.touchedDown && r.saved !== null) return { type: "SETTLED", attempt: r.attempt };
  return null;
}

/**
 * The next ritual event from the hang motion `m` (MFW-108): TOUCHED_DOWN once the ornament reached the tree, SETTLED once it rests
 * on the saved slot with no pending move. An attempt the motion does not draw falls back to the instant timing.
 */
export function nextTreeHangMotionEvent(r: RitualState, m: Readonly<HangMotionState>): RitualEvent | null {
  if (r.phase !== "RELEASING") return null;
  if (m.attempt !== r.attempt) return nextTreeHangRitualEvent(r);
  if (!r.touchedDown && m.touchedDown) return { type: "TOUCHED_DOWN", attempt: r.attempt };
  const saved = r.saved;
  if (
    r.touchedDown &&
    saved !== null &&
    saved.coord.mode === "CYLINDRICAL_SURFACE" &&
    m.phase === "rest" &&
    m.next === null &&
    sameTreeSlot(saved.coord, m.slot)
  ) {
    return { type: "SETTLED", attempt: r.attempt };
  }
  return null;
}
