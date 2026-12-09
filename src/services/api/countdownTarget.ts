import { COUNTDOWN_TARGET_OVERRIDE_ENV } from "@/config/countdownOverride.config";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { isProductionDeployment, type BackendEnv } from "./creationRepositoryFactory";

export interface ServerCountdownTargetDeps {
  /** Default: process.env, read at call time (per request). */
  readonly env?: BackendEnv;
}

/** ISO-8601 with an explicit offset or Z, so the value never depends on the server's time zone. */
const COUNTDOWN_TARGET_OVERRIDE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

/** The trimmed override value; null on production, when unset or blank. Not validated. */
export function selectCountdownTargetOverride(env: BackendEnv): string | null {
  if (isProductionDeployment(env)) return null;
  const raw = env[COUNTDOWN_TARGET_OVERRIDE_ENV];
  if (raw === undefined) return null;
  const value = raw.trim();
  return value === "" ? null : value;
}

/**
 * The countdown target in epoch ms (MFW-146). Server-only: never import from a "use client" module. An invalid
 * override fails to the real target. Never reads the request.
 */
export function resolveCountdownTargetMs(deps: ServerCountdownTargetDeps = {}): number {
  const env = deps.env ?? process.env;
  const configMs = Date.parse(newYearCountdownConfig.countdownTargetAt);
  const selected = selectCountdownTargetOverride(env);
  if (selected === null || !COUNTDOWN_TARGET_OVERRIDE_PATTERN.test(selected)) return configMs;
  const ms = Date.parse(selected);
  return Number.isFinite(ms) ? ms : configMs;
}
