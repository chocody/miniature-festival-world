/** Server − client clock offset from one request: Date.parse(serverIso) − (sentAtMs + receivedAtMs) / 2. Any non-finite input → 0. */
export function estimateServerClockOffsetMs(serverIso: string, sentAtMs: number, receivedAtMs: number): number {
  const server = Date.parse(serverIso);
  const offset = server - (sentAtMs + receivedAtMs) / 2;
  return Number.isFinite(offset) ? offset : 0;
}

export interface ServerClockSample {
  readonly offsetMs: number;
  readonly rttMs: number;
}

/** The offset of the lowest-RTT usable sample (ties: the earliest); null when none is usable (MFW-146). */
export function pickServerClockOffsetMs(samples: readonly (ServerClockSample | null)[]): number | null {
  let best: ServerClockSample | null = null;
  for (const s of samples) {
    if (s === null || !Number.isFinite(s.offsetMs) || !Number.isFinite(s.rttMs)) continue;
    if (best === null || s.rttMs < best.rttMs) best = s;
  }
  return best === null ? null : best.offsetMs;
}
