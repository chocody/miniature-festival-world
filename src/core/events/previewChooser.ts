import { FESTIVAL_EVENTS, type FestivalEventConfig, type FestivalEventId } from "@/config/events";
import { EVENT_FEATURE_FLAGS, isEventEnabled, type EventFeatureFlags } from "@/config/featureFlags.config";

export interface PreviewChooserOption {
  readonly eventId: FestivalEventId;
  readonly nameTh: string;
  readonly name: string;
  readonly current: boolean;
}

export interface PreviewChooserModel {
  readonly options: readonly PreviewChooserOption[];
}

/** Enabled events (isEventEnabled) in roadmap order; `current` is true only for currentEventId. */
export function listPreviewChooserOptions(
  currentEventId: FestivalEventId | null,
  events: readonly FestivalEventConfig[] = FESTIVAL_EVENTS,
  flags: EventFeatureFlags = EVENT_FEATURE_FLAGS,
): PreviewChooserOption[] {
  return events
    .filter((e) => isEventEnabled(e.id, flags))
    .map((e) => ({ eventId: e.id, nameTh: e.nameTh, name: e.name, current: e.id === currentEventId }));
}
