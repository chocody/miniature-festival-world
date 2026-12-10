import { SERVER_CLOCK_SAMPLE_COUNT } from "@/config/serverClock.config";
import { estimateServerClockOffsetMs, pickServerClockOffsetMs, type ServerClockSample } from "@/core/ritual/serverClock";
import { TIME_API_PATH } from "./apiPaths";

export interface ServerTimeFetchOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly signal?: AbortSignal;
}

/** One GET /api/time round trip → offset and RTT; null on any failure (MFW-146). */
export async function sampleServerClock(options: ServerTimeFetchOptions = {}): Promise<ServerClockSample | null> {
  const doFetch = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  try {
    const sentAt = now();
    const response = await doFetch(TIME_API_PATH, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      signal: options.signal,
    });
    const receivedAt = now();
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
    const serverNow = (body as { now?: unknown }).now;
    if (typeof serverNow !== "string" || !Number.isFinite(Date.parse(serverNow))) return null;
    return {
      offsetMs: estimateServerClockOffsetMs(serverNow, sentAt, receivedAt),
      rttMs: receivedAt - sentAt,
    };
  } catch {
    return null;
  }
}

/** SERVER_CLOCK_SAMPLE_COUNT sequential samples → the lowest-RTT offset, or null. */
export async function syncServerClockOffset(options: ServerTimeFetchOptions = {}): Promise<number | null> {
  const samples: (ServerClockSample | null)[] = [];
  for (let i = 0; i < SERVER_CLOCK_SAMPLE_COUNT; i += 1) {
    if (options.signal?.aborted) break;
    samples.push(await sampleServerClock(options));
  }
  return pickServerClockOffsetMs(samples);
}
