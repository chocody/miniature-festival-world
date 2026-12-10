import { ACTIVE_EVENT_OVERRIDE, ACTIVE_EVENT_OVERRIDE_ENV } from "@/config/activeEvent.config";
import { FESTIVAL_EVENT_IDS, type FestivalEventId } from "@/config/events/types";
import { PREVIEW_EVENT_QUERY_PARAM } from "@/config/previewEventChooser.config";
import { EVENT_FEATURE_FLAGS, resolveEventFeatureFlags, type EventFeatureFlags } from "@/config/featureFlags.config";
import { findNearestWindow, resolveActiveEvent, type ActiveEventResolution } from "@/core/events";
import { listPreviewChooserOptions, type PreviewChooserModel } from "@/core/events/previewChooser";
import { isProductionDeployment, type BackendEnv } from "./creationRepositoryFactory";

export interface ServerActiveEventDeps {
  /** Default: process.env, read at call time (per request). */
  readonly env?: BackendEnv;
  /** Default: ACTIVE_EVENT_OVERRIDE. Injectable for tests only. */
  readonly constantOverride?: FestivalEventId | null;
  /** Default: EVENT_FEATURE_FLAGS. Injectable for tests only (e.g. `{ ...EVENT_FEATURE_FLAGS, new_year: true }`). */
  readonly flags?: EventFeatureFlags;
}

/** The override in force: the trimmed env value (non-production, non-blank), else the code constant. Not validated. */
export function selectActiveEventOverride(env: BackendEnv, constantOverride: FestivalEventId | null): string | null {
  if (isProductionDeployment(env)) return constantOverride;
  const raw = env[ACTIVE_EVENT_OVERRIDE_ENV];
  if (raw === undefined) return constantOverride;
  const value = raw.trim();
  return value === "" ? constantOverride : value;
}

/**
 * The resolver POST /api/creations and the page share (MFW-53, MFW-88). Server-only: never import from a
 * "use client" module. It never sees a request choice.
 * Precedence: non-production: env > code constant > date; production: code constant > date (env ignored).
 * Unknown ids fail closed. The page alone adds a request choice off production, through `resolvePageActiveEvent`.
 */
export function resolveServerActiveEvent(nowMs: number, deps: ServerActiveEventDeps = {}): ActiveEventResolution {
  const env = deps.env ?? process.env;
  const constantOverride = "constantOverride" in deps ? (deps.constantOverride ?? null) : ACTIVE_EVENT_OVERRIDE;
  return resolveSelected(nowMs, selectActiveEventOverride(env, constantOverride), env, deps.flags);
}

/** Flags are resolved on every call (per request), never cached: `"non_production"` depends on this env. */
function resolveSelected(
  nowMs: number,
  selected: string | null,
  env: BackendEnv,
  flags: EventFeatureFlags = EVENT_FEATURE_FLAGS,
): ActiveEventResolution {
  if (selected !== null && !(FESTIVAL_EVENT_IDS as readonly string[]).includes(selected)) {
    return { kind: "none", nearest: findNearestWindow(nowMs) };
  }
  const resolved = resolveEventFeatureFlags(isProductionDeployment(env), flags);
  return resolveActiveEvent(nowMs, { override: selected as FestivalEventId | null, flags: resolved });
}

export type PageSearchParams = Readonly<Record<string, string | string[] | undefined>>;

export interface PageActiveEvent {
  readonly resolution: ActiveEventResolution;
  /** null on production: the page renders no chooser. */
  readonly chooser: PreviewChooserModel | null;
}

/**
 * The page's resolver (MFW-155). Production never awaits `query`. Off production the order is
 * query > env override > code constant > date; an invalid query fails closed and never falls back.
 */
export async function resolvePageActiveEvent(
  nowMs: number,
  query: Promise<PageSearchParams>,
  deps: ServerActiveEventDeps = {},
): Promise<PageActiveEvent> {
  const env = deps.env ?? process.env;
  if (isProductionDeployment(env)) return { resolution: resolveServerActiveEvent(nowMs, deps), chooser: null };
  const raw = (await query)[PREVIEW_EVENT_QUERY_PARAM];
  let resolution: ActiveEventResolution;
  if (raw === undefined || raw === "") resolution = resolveServerActiveEvent(nowMs, deps);
  else if (typeof raw !== "string") resolution = { kind: "none", nearest: findNearestWindow(nowMs) };
  else resolution = resolveSelected(nowMs, raw, env, deps.flags);
  return {
    resolution,
    chooser: {
      options: listPreviewChooserOptions(
        resolution.kind === "active" ? resolution.eventId : null,
        undefined,
        resolveEventFeatureFlags(false, deps.flags),
      ),
    },
  };
}

export function isServerActiveEvent(eventId: FestivalEventId, nowMs: number, deps: ServerActiveEventDeps = {}): boolean {
  const r = resolveServerActiveEvent(nowMs, deps);
  return r.kind === "active" && r.eventId === eventId;
}

/**
 * The write gate of POST /api/creations (MFW-156). Production: exactly `isServerActiveEvent` (no request choice, the env
 * override ignored). Off production: also every event the preview chooser offers (enabled once the flags are resolved for a
 * non-production deployment), so a preview opened with `?event=<id>` can save what it shows. The request body's event id is
 * the only input; the page's query is never read here.
 */
export function isServerWritableEvent(eventId: FestivalEventId, nowMs: number, deps: ServerActiveEventDeps = {}): boolean {
  if (isServerActiveEvent(eventId, nowMs, deps)) return true;
  const env = deps.env ?? process.env;
  if (isProductionDeployment(env)) return false;
  return listPreviewChooserOptions(null, undefined, resolveEventFeatureFlags(false, deps.flags)).some((o) => o.eventId === eventId);
}
