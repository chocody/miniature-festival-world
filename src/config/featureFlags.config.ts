import type { FestivalEventId } from "./events";

/** MFW-152: enabled off production at any time, and on production from this instant on (ISO 8601 with an offset). */
export interface EventOpening {
  readonly productionFrom: string;
}
/** `"non_production"` = enabled only off a production deployment (MFW-127); both it and an opening are resolved per request on the server. */
export type EventFeatureFlagValue = boolean | "non_production" | EventOpening;
export type EventFeatureFlags = Readonly<Record<FestivalEventId, EventFeatureFlagValue>>;
/** Flags after resolution: plain booleans, what `isEventEnabled` and the core resolvers read. */
export type ResolvedEventFeatureFlags = Readonly<Record<FestivalEventId, boolean>>;

/**
 * Which festivals are built and may become active (MFW-53). Loy Krathong and Christmas (MFW-88);
 * production still opens only what `ACTIVE_EVENT_OVERRIDE` or the date window allows.
 * New Year opens on production by itself at the start of its window (owner, 2026-12-22, MFW-152); until then neither the date rule, the
 * festival chooser nor the write gate offers it there. Staging, previews and e2e can open it at any time.
 */
export const EVENT_FEATURE_FLAGS: EventFeatureFlags = Object.freeze({
  loy_krathong: true,
  christmas: true,
  new_year: Object.freeze({ productionFrom: "2026-12-28T00:00:00+07:00" }),
  chinese_new_year: false,
  valentines: false,
  songkran: false,
  mid_autumn: false,
  halloween: false,
});

const isOpening = (value: unknown): value is EventOpening =>
  typeof value === "object" && value !== null && typeof (value as { productionFrom?: unknown }).productionFrom === "string";

/**
 * Turns flag values into booleans for one request. Pure: the caller says whether this is a production deployment.
 * `true` -> true, `false` -> false, `"non_production"` -> `!isProduction`, an opening -> `!isProduction` or `nowMs` has reached it,
 * anything else -> false (fail closed). Without a time an opening stays closed on production.
 */
export function resolveEventFeatureFlags(
  isProduction: boolean,
  flags: EventFeatureFlags = EVENT_FEATURE_FLAGS,
  nowMs: number = Number.NaN,
): ResolvedEventFeatureFlags {
  const out: Record<string, boolean> = {};
  for (const [id, value] of Object.entries(flags)) {
    if (isOpening(value)) out[id] = !isProduction || nowMs >= Date.parse(value.productionFrom);
    else out[id] = value === true || (value === "non_production" && !isProduction);
  }
  return Object.freeze(out) as ResolvedEventFeatureFlags;
}

/**
 * True only when `flags` has an own property `id` set to exactly `true`.
 * An unresolved `"non_production"` or opening is therefore disabled (fail closed for callers that skip resolution).
 * Unknown ids and inherited keys ("__proto__", "toString", ...) are never enabled.
 */
export function isEventEnabled(id: string, flags: EventFeatureFlags = EVENT_FEATURE_FLAGS): boolean {
  return (
    Object.prototype.hasOwnProperty.call(flags, id) &&
    (flags as Readonly<Record<string, unknown>>)[id] === true
  );
}
