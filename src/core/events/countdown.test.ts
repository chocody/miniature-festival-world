// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { countdownParts, countdownState, fireworkShowStart, type CountdownPhase } from "./countdown";

const T = Date.parse(newYearCountdownConfig.countdownTargetAt);
const at = (iso: string) => Date.parse(iso);

const MATRIX = [
  { id: "CD1", now: "2026-12-28T00:00:00.000+07:00", phase: "before", remainingMs: 345_600_000, parts: [4, 0, 0, 0], total: 345_600 },
  { id: "CD2", now: "2026-12-31T23:58:59.500+07:00", phase: "before", remainingMs: 60_500, parts: [0, 0, 1, 1], total: 61 },
  { id: "CD3", now: "2026-12-31T23:59:59.400+07:00", phase: "final_minute", remainingMs: 600, parts: [0, 0, 0, 1], total: 1 },
  { id: "CD4", now: "2027-01-01T00:00:00.000+07:00", phase: "show", remainingMs: 0, parts: [0, 0, 0, 0], total: 0 },
  { id: "CD5", now: "2027-01-01T00:01:00.000+07:00", phase: "greeting", remainingMs: 0, parts: [0, 0, 0, 0], total: 0 },
  { id: "CD6", now: "2027-01-01T00:10:00.000+07:00", phase: "after", remainingMs: 0, parts: [0, 0, 0, 0], total: 0 },
] as const;
const CD8 = "2026-12-30T12:34:56.789+07:00";

function allStates() {
  return [...MATRIX.map((m) => m.now), CD8].map((iso) => countdownState(at(iso), T, newYearCountdownConfig));
}

describe.each(["Asia/Bangkok", "America/New_York"])("countdown under TZ=%s", (tz) => {
  beforeAll(() => vi.stubEnv("TZ", tz));
  afterAll(() => vi.unstubAllEnvs());

  it("CD0 the time zone really switched", () => {
    expect(new Date(T).getHours()).toBe(tz === "Asia/Bangkok" ? 0 : 12);
  });

  it.each(MATRIX)("$id $now", ({ now, phase, remainingMs, parts, total }) => {
    const s = countdownState(at(now), T, newYearCountdownConfig);
    expect(s.phase).toBe(phase);
    expect(s.remainingMs).toBe(remainingMs);
    expect([s.parts.days, s.parts.hours, s.parts.minutes, s.parts.seconds]).toEqual(parts);
    expect(s.parts.totalSeconds).toBe(total);
  });

  it("CD7 edges", () => {
    const st = (n: number) => countdownState(n, T, newYearCountdownConfig);
    expect(st(T - 60_001)).toMatchObject({ phase: "before", parts: { totalSeconds: 61 } });
    expect(st(T - 60_000)).toMatchObject({ phase: "final_minute", parts: { totalSeconds: 60 } });
    expect(st(T - 1)).toMatchObject({ phase: "final_minute", parts: { totalSeconds: 1 } });
    expect(st(T + 59_999).phase).toBe("show");
    expect(st(T + 599_999).phase).toBe("greeting");
  });

  it("CD8 odd instant", () => {
    const s = countdownState(at(CD8), T, newYearCountdownConfig);
    expect(s.phase).toBe("before");
    expect([s.parts.days, s.parts.hours, s.parts.minutes, s.parts.seconds]).toEqual([1, 11, 25, 4]);
    expect(s.parts.totalSeconds).toBe(127_504);
  });
});

describe("countdown", () => {
  it("CD9 agrees across time zones", () => {
    vi.stubEnv("TZ", "Asia/Bangkok");
    const bangkok = allStates();
    vi.stubEnv("TZ", "America/New_York");
    const newYork = allStates();
    vi.unstubAllEnvs();
    expect(newYork).toEqual(bangkok);
  });

  it("CD10 rejects non-finite input and stays zone-free", () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(() => countdownState(bad, T, newYearCountdownConfig)).toThrow(RangeError);
      expect(() => countdownState(T, bad, newYearCountdownConfig)).toThrow(RangeError);
    }
    const source = readFileSync(join(__dirname, "countdown.ts"), "utf8");
    expect(source).not.toMatch(/new Date\(|Intl\.|\.get(Hours|Date|Day|Month|FullYear|Minutes|Seconds|TimezoneOffset)\(|toLocale/);
    const parts = countdownParts(-5);
    expect(parts).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 });
    for (const v of Object.values(parts)) expect(Object.is(v, 0)).toBe(true);
  });

  it("CD11 (MFW-148) the firework show starts at midnight on the device clock, in the show phase only", () => {
    expect(fireworkShowStart(null)).toBeNull();
    for (const phase of ["before", "final_minute", "greeting", "after"] satisfies CountdownPhase[]) {
      expect(fireworkShowStart({ phase, midnightAtMs: T }), phase).toBeNull();
    }
    expect(fireworkShowStart({ phase: "show", midnightAtMs: T })).toBe(T);
  });
});
