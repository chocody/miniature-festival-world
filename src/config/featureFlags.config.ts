import type { FestivalEventId } from "./events";

/** `"non_production"` = enabled only off a production deployment (MFW-127); resolved per request on the server. */
export type EventFeatureFlagValue = boolean | "non_production";
export type EventFeatureFlags = Readonly<Record<FestivalEventId, EventFeatureFlagValue>>;
/** Flags after resolution: plain booleans, what `isEventEnabled` and the core resolvers read. */
export type ResolvedEventFeatureFlags = Readonly<Record<FestivalEventId, boolean>>;

/**
 * Which festivals are built and may become active (MFW-53). Loy Krathong and Christmas (MFW-88);
 * production still opens only what `ACTIVE_EVENT_OVERRIDE` or the date window allows.
 * New Year is `"non_production"` (MFW-127): staging, previews and e2e can open it, production cannot until the
 * launch switch sets it to `true` (story 17.27).
 */
export const EVENT_FEATURE_FLAGS: EventFeatureFlags = Object.freeze({
  loy_krathong: true,
  christmas: true,
  new_year: "non_production",
  chinese_new_year: false,
  valentines: false,
  songkran: false,
  mid_autumn: false,
  halloween: false,
});

/**
 * Turns flag values into booleans for one request. Pure: the caller says whether this is a production deployment.
 * `true` -> true, `false` -> false, `"non_production"` -> `!isProduction`, anything else -> false (fail closed).
 */
export function resolveEventFeatureFlags(
  isProduction: boolean,
  flags: EventFeatureFlags = EVENT_FEATURE_FLAGS,
): ResolvedEventFeatureFlags {
  const out: Record<string, boolean> = {};
  for (const [id, value] of Object.entries(flags)) {
    out[id] = value === true || (value === "non_production" && !isProduction);
  }
  return Object.freeze(out) as ResolvedEventFeatureFlags;
}

/**
 * True only when `flags` has an own property `id` set to exactly `true`.
 * An unresolved `"non_production"` is therefore disabled (fail closed for callers that skip resolution).
 * Unknown ids and inherited keys ("__proto__", "toString", ...) are never enabled.
 */
export function isEventEnabled(id: string, flags: EventFeatureFlags = EVENT_FEATURE_FLAGS): boolean {
  return (
    Object.prototype.hasOwnProperty.call(flags, id) &&
    (flags as Readonly<Record<string, unknown>>)[id] === true
  );
}
