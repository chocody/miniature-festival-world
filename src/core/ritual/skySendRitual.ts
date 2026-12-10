import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { HangMotionState } from "@/core/effects/treeHangMotion";
import { sameSkyGhost, savedSkyGhost, type SkyGhost } from "@/core/world/skySend";
import type { RitualEvent, RitualState } from "./ritualStateMachine";
import { nextTreeHangRitualEvent } from "./treeHangRitual";

/*
 * MFW-142 (story 17-17): the timing of the New Year send ritual, from the star's flight motion: TOUCHED_DOWN when the flight ends,
 * SETTLED when the star rests on the saved slot with no pending move. An attempt the scene draws nothing for keeps the instant timing
 * (nextTreeHangRitualEvent). The tree check of nextTreeHangMotionEvent is replaced by the sky ghost match. Import by path (not from
 * the `@/core/ritual` barrel).
 */
export function nextSkySendMotionEvent(r: RitualState, m: Readonly<HangMotionState<SkyGhost>>): RitualEvent | null {
  if (r.phase !== "RELEASING") return null;
  if (m.attempt !== r.attempt) return nextTreeHangRitualEvent(r);
  if (!r.touchedDown && m.touchedDown) return { type: "TOUCHED_DOWN", attempt: r.attempt };
  if (
    r.touchedDown &&
    m.phase === "rest" &&
    m.next === null &&
    sameSkyGhost(savedSkyGhost(r.saved, NEW_YEAR_SKY.maxZones), m.slot)
  ) {
    return { type: "SETTLED", attempt: r.attempt };
  }
  return null;
}
