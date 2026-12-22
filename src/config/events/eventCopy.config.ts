import type { FestivalEventId } from "@/config/events";
import type { FlowStepCopy } from "@/config/ui.config";
import type { WishComposerIssue } from "@/config/wish.config";
import type { FlowState } from "@/core/flow";
import type { RitualErrorKind } from "@/core/ritual/ritualStateMachine";
import { CHRISTMAS_COPY } from "./christmas.copy";
import { LOY_KRATHONG_COPY } from "./loyKrathong.copy";
import { NEW_YEAR_COPY } from "./newYear.copy";

export type EventFindMyIconId = "krathong" | "ornament" | "star";
export interface EventCustomizerCopy {
  readonly panelLabel: string;
  readonly designGroupLabel: string;
  readonly viewGroupLabel: string;
  readonly rotateLeft: string;
  readonly rotateRight: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly done: string;
  readonly gestureHint: string;
}
export interface EventRitualCopy {
  readonly panelLabel: string;
  readonly hint: string;
  readonly releaseButton: string;
  readonly releasing: string;
  readonly dropOnWater: string;
  readonly errors: Readonly<Record<RitualErrorKind, string>>;
}
export interface EventWishCopy {
  readonly title: string;
  readonly textLabel: string;
  readonly textPlaceholder: string;
  readonly nameLabel: string;
  readonly namePlaceholder: string;
  readonly nameHint: string;
  readonly issues: Readonly<Record<Exclude<WishComposerIssue, "name_blocked" | "wish_blocked">, string>>;
  readonly submit: string;
}
export interface EventInspectCopy {
  readonly dialogTitle: string;
  readonly wishHeading: string;
  readonly fromLabel: string;
  readonly close: string;
  readonly reportRateLimited: string;
}
export interface EventMyCreationsCopy {
  readonly openButton: string;
  readonly title: string;
  readonly searching: string;
  readonly found: string;
  readonly notFound: string;
  readonly failed: string;
}
export interface EventOwnerWishCopy {
  readonly heading: string;
  readonly deviceOnlyNote: string;
  readonly reveal: string;
  readonly revealing: string;
  readonly hide: string;
  readonly none: string;
  readonly failed: string;
  readonly retry: string;
}
export interface EventOwnerSwitchCopy {
  readonly heading: string;
  readonly loading: string;
  readonly loadFailed: string;
  readonly retryLoad: string;
  readonly saving: string;
  readonly switchedOn: string;
  readonly switchedOff: string;
  readonly stayedPrivate: string;
  readonly hidden: string;
  readonly notFound: string;
  readonly failed: string;
}
export interface EventZoneNavVerticalCopy {
  readonly up: string;
  readonly down: string;
}
export interface EventZoneNavCopy {
  readonly navLabel: string;
  readonly upstream: string;
  readonly downstream: string;
  readonly loading: string;
  readonly error: string;
  readonly retry: string;
  readonly vertical: EventZoneNavVerticalCopy | null;
}
/** The create entry (MFW-154): `start` = the landing button text; `cancel` = the customizer close control's aria-label. */
export interface EventCreateCopy {
  readonly start: string;
  readonly cancel: string;
  /** The customize bar's secondary "look at the world" action (MFW-113, open question 65); `null` = the event has none. */
  readonly visit: string | null;
}
/** `{days}`, `{time}` and `{seconds}` are placeholders the countdown UI (17.21) fills; this card only stores the strings. */
export interface EventCountdownCopy {
  /** The screen-reader line before the final minute (days and hh:mm). */
  readonly chip: string;
  /** The units under the constellation digits in the sky (MFW-171). */
  readonly hoursUnit: string;
  readonly minutesUnit: string;
  readonly secondsUnit: string;
  readonly finalMinute: string;
  readonly thaiTimeNote: string;
  readonly greeting: string;
  /** The button that plays the midnight show again, and the same button while it plays (MFW-177). */
  readonly replay: string;
  readonly stopReplay: string;
}
/** The loading screen (MFW-162, DRAFT copy): a status line and the greetings that rotate below it (at least one). */
export interface EventLoadingCopy {
  readonly status: string;
  readonly greetings: readonly [string, ...string[]];
}
export interface EventCopy {
  readonly flowSteps: Readonly<Record<FlowState, FlowStepCopy>>;
  readonly customizer: EventCustomizerCopy;
  readonly ritual: EventRitualCopy;
  readonly wish: EventWishCopy;
  readonly inspect: EventInspectCopy;
  readonly myCreations: EventMyCreationsCopy;
  readonly ownerWish: EventOwnerWishCopy;
  readonly ownerSwitch: EventOwnerSwitchCopy;
  readonly sceneTapHint: string;
  readonly zoneNav: EventZoneNavCopy;
  readonly findMyIcon: EventFindMyIconId;
  readonly create: EventCreateCopy;
  /** `null` = the event has no countdown. */
  readonly countdown: EventCountdownCopy | null;
  readonly loading: EventLoadingCopy;
}

/**
 * One entry per event; adding an event = one `<event>.copy.ts` file + one row here. An event without a row falls back to Loy
 * (today's behaviour, e.g. Songkran).
 */
export const EVENT_COPY: Readonly<Partial<Record<FestivalEventId, EventCopy>>> = Object.freeze({
  loy_krathong: LOY_KRATHONG_COPY,
  christmas: CHRISTMAS_COPY,
  new_year: NEW_YEAR_COPY,
});

export function getEventCopy(eventId: FestivalEventId | null): EventCopy {
  return (eventId === null ? undefined : EVENT_COPY[eventId]) ?? LOY_KRATHONG_COPY;
}
