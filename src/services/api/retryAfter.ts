import { RETRY_AFTER_MAX_SECONDS } from "@/config/retryAfter.config";

export const HTTP_TOO_MANY_REQUESTS = 429;

const clamp = (seconds: number): number => Math.min(RETRY_AFTER_MAX_SECONDS, Math.max(0, seconds));

/** Seconds to wait from a Retry-After header value (RFC 9110 §10.2.3). Pure; never throws. Unknown → 0. */
export function parseRetryAfterSeconds(value: string | null, nowMs: number): number {
  if (value === null) return 0;
  const text = value.trim();
  if (text === "") return 0;
  if (/^\d+$/.test(text)) return clamp(Number(text));
  const at = Date.parse(text);
  if (Number.isFinite(at)) return clamp(Math.ceil((at - nowMs) / 1000));
  return 0;
}
