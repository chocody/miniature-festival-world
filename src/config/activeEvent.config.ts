import type { FestivalEventId } from "./events/types";

/**
 * The code constant is the private-test override (owner, open question 26, MFW-53): it forces the active
 * event whatever the date. null = resolve by date. null since MFW-159 (owner, 2026-12-10): production opens the
 * festival nearest today (see DEFAULT_EVENT_NEARBY_MS) and every deployment shows the festival chooser.
 * `ACTIVE_EVENT_OVERRIDE_ENV` names a server-only env var that overrides the constant on non-production
 * deployments only (owner, 2026-11-27, open question 26, MFW-88); it is ignored when VERCEL_ENV=production.
 * Still SERVER-ONLY: imported only by src/services/api/activeEvent.ts (pinned by
 * tests/unit/active-event-boundary.test.ts).
 * Precedence (MFW-155, MFW-159): non-production: ?event= query (page only) > env > this constant > date rules;
 * production: ?event= query (page only) > this constant > date rules (the env is ignored). The query is read only
 * through resolvePageActiveEvent.
 */
export const ACTIVE_EVENT_OVERRIDE: FestivalEventId | null = null;

const MS_PER_DAY = 86_400_000;
/** "1 เดือน" (owner, 2026-12-10, MFW-159), read as 30 days: the farthest a date window may be from now to be the default. */
export const DEFAULT_EVENT_NEARBY_DAYS = 30;
export const DEFAULT_EVENT_NEARBY_MS = DEFAULT_EVENT_NEARBY_DAYS * MS_PER_DAY;

export const ACTIVE_EVENT_OVERRIDE_ENV = "MFW_ACTIVE_EVENT_OVERRIDE";
