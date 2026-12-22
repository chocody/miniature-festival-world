import { ACTIVE_EVENT_OVERRIDE, ACTIVE_EVENT_OVERRIDE_ENV, DEFAULT_EVENT_NEARBY_MS } from "@/config/activeEvent.config";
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
  /** Default: DEFAULT_EVENT_NEARBY_MS. Injectable for tests only. */
  readonly nearbyMs?: number;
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
 * The date rule opens an enabled window holding now, else the enabled window nearest now within `nearbyMs` (MFW-159).
 * Unknown ids fail closed. The page alone adds a request choice, through `resolvePageActiveEvent`.
 */
export function resolveServerActiveEvent(nowMs: number, deps: ServerActiveEventDeps = {}): ActiveEventResolution {
  const env = deps.env ?? process.env;
  const constantOverride = "constantOverride" in deps ? (deps.constantOverride ?? null) : ACTIVE_EVENT_OVERRIDE;
  return resolveSelected(nowMs, selectActiveEventOverride(env, constantOverride), env, deps);
}

/** Flags are resolved on every call (per request), never cached: `"non_production"` depends on this env, an opening also on the time. */
function resolveSelected(
  nowMs: number,
  selected: string | null,
  env: BackendEnv,
  deps: ServerActiveEventDeps,
): ActiveEventResolution {
  if (selected !== null && !(FESTIVAL_EVENT_IDS as readonly string[]).includes(selected)) {
    return { kind: "none", nearest: findNearestWindow(nowMs) };
  }
  return resolveActiveEvent(nowMs, {
    override: selected as FestivalEventId | null,
    flags: deploymentFlags(env, nowMs, deps.flags),
    nearbyMs: deps.nearbyMs ?? DEFAULT_EVENT_NEARBY_MS,
  });
}

function deploymentFlags(env: BackendEnv, nowMs: number, flags: EventFeatureFlags = EVENT_FEATURE_FLAGS) {
  return resolveEventFeatureFlags(isProductionDeployment(env), flags, nowMs);
}

export type PageSearchParams = Readonly<Record<string, string | string[] | undefined>>;

export interface PageActiveEvent {
  readonly resolution: ActiveEventResolution;
  /** The festival chooser, on every deployment since MFW-159. */
  readonly chooser: PreviewChooserModel;
}

/**
 * The page's resolver (MFW-155, MFW-159). Order: query > (env override, non-production only) > code constant > date.
 * An invalid query fails closed and never falls back. The chooser lists the events enabled for this deployment.
 */
export async function resolvePageActiveEvent(
  nowMs: number,
  query: Promise<PageSearchParams>,
  deps: ServerActiveEventDeps = {},
): Promise<PageActiveEvent> {
  const env = deps.env ?? process.env;
  const raw = (await query)[PREVIEW_EVENT_QUERY_PARAM];
  let resolution: ActiveEventResolution;
  if (raw === undefined || raw === "") resolution = resolveServerActiveEvent(nowMs, deps);
  else if (typeof raw !== "string") resolution = { kind: "none", nearest: findNearestWindow(nowMs) };
  else resolution = resolveSelected(nowMs, raw, env, deps);
  return {
    resolution,
    chooser: {
      options: listPreviewChooserOptions(
        resolution.kind === "active" ? resolution.eventId : null,
        undefined,
        deploymentFlags(env, nowMs, deps.flags),
      ),
    },
  };
}

export function isServerActiveEvent(eventId: FestivalEventId, nowMs: number, deps: ServerActiveEventDeps = {}): boolean {
  const r = resolveServerActiveEvent(nowMs, deps);
  return r.kind === "active" && r.eventId === eventId;
}

/**
 * The write gate of POST /api/creations (MFW-156, MFW-159). The server-active event, plus every event the festival
 * chooser offers on this deployment (enabled once the flags are resolved for it), so a page opened with `?event=<id>`
 * can save what it shows, production included. The request body's event id is the only input; the page's query is
 * never read here.
 */
export function isServerWritableEvent(eventId: FestivalEventId, nowMs: number, deps: ServerActiveEventDeps = {}): boolean {
  if (isServerActiveEvent(eventId, nowMs, deps)) return true;
  const env = deps.env ?? process.env;
  return listPreviewChooserOptions(null, undefined, deploymentFlags(env, nowMs, deps.flags)).some((o) => o.eventId === eventId);
}
