import type { RitualEvent, RitualState } from "./ritualStateMachine";

/*
 * MFW-107 (backlog 16.21): the tree hang finishes at once — the ornament touches down as soon as its slot is known and settles
 * as soon as the server saved it (closes the MFW-100 carry note). No SKIP_ANIMATION, which would latch `instant` for later
 * rituals. 16.22 replaces this timing with the flight. Import by path (not from the `@/core/ritual` barrel).
 */
export function nextTreeHangRitualEvent(r: RitualState): RitualEvent | null {
  if (r.phase !== "RELEASING") return null;
  if (r.landing !== null && !r.touchedDown) return { type: "TOUCHED_DOWN", attempt: r.attempt };
  if (r.touchedDown && r.saved !== null) return { type: "SETTLED", attempt: r.attempt };
  return null;
}
