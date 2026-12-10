/**
 * Names a server-only env var that moves the New Year countdown target on non-production deployments, so staging
 * can rehearse midnight (MFW-146). It is ignored when VERCEL_ENV=production and is never a public (browser-exposed) variable, a query,
 * a cookie or a header. SERVER-ONLY: imported only by src/services/api/countdownTarget.ts (pinned by
 * tests/unit/countdown-target-boundary.test.ts).
 */
export const COUNTDOWN_TARGET_OVERRIDE_ENV = "MFW_COUNTDOWN_TARGET_OVERRIDE";
