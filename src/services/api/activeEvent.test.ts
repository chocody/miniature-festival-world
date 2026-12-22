// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_EVENT_OVERRIDE, ACTIVE_EVENT_OVERRIDE_ENV, DEFAULT_EVENT_NEARBY_MS } from "@/config/activeEvent.config";
import { findNearestWindow } from "@/core/events";
import {
  isServerActiveEvent,
  resolvePageActiveEvent,
  resolveServerActiveEvent,
  selectActiveEventOverride,
  type PageSearchParams,
} from "./activeEvent";

const DEC1 = Date.parse("2026-12-01T12:00:00+07:00");
const DEC10 = Date.parse("2026-12-10T12:00:00+07:00");
const XMAS = Date.parse("2026-12-22T12:00:00+07:00");
const XMAS_START = Date.parse("2026-12-20T00:00:00+07:00");
const XMAS_END = Date.parse("2026-12-27T00:00:00+07:00");
const ENV = ACTIVE_EVENT_OVERRIDE_ENV;
const LOY = { kind: "active", eventId: "loy_krathong", source: "override" } as const;
const CHRISTMAS_OVERRIDE = { kind: "active", eventId: "christmas", source: "override" } as const;

afterEach(() => vi.unstubAllEnvs());

describe("server active event resolver", () => {
  it("AE1 env beats the constant on a non-production deployment", () => {
    for (const vercel of ["preview", "development", undefined]) {
      const deps = { env: { VERCEL_ENV: vercel, [ENV]: "christmas" }, constantOverride: "loy_krathong" as const };
      expect(resolveServerActiveEvent(DEC1, deps)).toEqual(CHRISTMAS_OVERRIDE);
      expect(isServerActiveEvent("christmas", DEC1, deps)).toBe(true);
      expect(isServerActiveEvent("loy_krathong", DEC1, deps)).toBe(false);
    }
  });

  it("AE2 production ignores the env", () => {
    for (const vercel of ["production", " production "]) {
      const env = { VERCEL_ENV: vercel, [ENV]: "christmas" };
      for (const t of [DEC1, XMAS]) {
        expect(resolveServerActiveEvent(t, { env, constantOverride: "loy_krathong" })).toEqual(LOY);
      }
      const none = resolveServerActiveEvent(DEC1, { env, constantOverride: null, nearbyMs: 0 });
      expect(none).toEqual({ kind: "none", nearest: findNearestWindow(DEC1) });
    }
  });

  it("AE3 the constant beats the date", () => {
    const deps = { env: {}, constantOverride: "loy_krathong" as const };
    for (const t of [DEC1, XMAS, Date.parse("2030-01-01T00:00:00+07:00"), Number.NaN]) {
      expect(resolveServerActiveEvent(t, deps)).toEqual(LOY);
      expect(isServerActiveEvent("christmas", t, deps)).toBe(false);
    }
  });

  it("AE4 the date when neither override is set (strict window rule, nearbyMs 0)", () => {
    const envs = [{}, { [ENV]: "" }, { [ENV]: "   " }];
    const cases = [
      ...envs.map((env) => ({ env })),
      { env: { VERCEL_ENV: "production", [ENV]: "christmas" } },
      { env: { VERCEL_ENV: "production" } },
    ];
    for (const { env } of cases) {
      const deps = { env, constantOverride: null, nearbyMs: 0 };
      expect(resolveServerActiveEvent(XMAS, deps)).toEqual({ kind: "active", eventId: "christmas", source: "date" });
      const before = resolveServerActiveEvent(XMAS_START - 1, deps);
      expect(before.kind).toBe("none");
      expect(before.kind === "none" && before.nearest?.eventId).toBe("christmas");
      expect(resolveServerActiveEvent(XMAS_START, deps)).toMatchObject({ kind: "active", eventId: "christmas" });
      expect(resolveServerActiveEvent(XMAS_END, deps).kind).toBe("none");
    }
  });

  it("AE5 unknown or disabled env ids fail closed", () => {
    for (const value of ["nope", "CHRISTMAS", "__proto__", "toString", "halloween"]) {
      const deps = { env: { VERCEL_ENV: "preview", [ENV]: value }, constantOverride: "loy_krathong" as const };
      for (const t of [DEC1, XMAS]) {
        expect(resolveServerActiveEvent(t, deps)).toEqual({ kind: "none", nearest: findNearestWindow(t) });
        expect(isServerActiveEvent("loy_krathong", t, deps)).toBe(false);
      }
    }
  });

  it("AE6 the env value is trimmed", () => {
    const deps = { env: { VERCEL_ENV: "preview", [ENV]: "  christmas  " }, constantOverride: "loy_krathong" as const };
    expect(resolveServerActiveEvent(DEC1, deps)).toEqual(CHRISTMAS_OVERRIDE);
  });

  it("AE7 reads process.env on every call (per request)", () => {
    const deps = { constantOverride: "loy_krathong" as const };
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv(ENV, "christmas");
    expect(resolveServerActiveEvent(DEC1, deps)).toEqual(CHRISTMAS_OVERRIDE);
    vi.stubEnv(ENV, "");
    expect(resolveServerActiveEvent(DEC1, deps)).toEqual(LOY);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv(ENV, "christmas");
    expect(resolveServerActiveEvent(DEC1, deps)).toEqual(LOY);
  });

  it("AE8 defaults (MFW-159): no constant override; the date, then the nearest festival within 30 days", () => {
    vi.stubEnv(ENV, "");
    expect(ACTIVE_EVENT_OVERRIDE).toBeNull();
    expect(DEFAULT_EVENT_NEARBY_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(resolveServerActiveEvent(XMAS)).toEqual({ kind: "active", eventId: "christmas", source: "date" });
    expect(resolveServerActiveEvent(DEC10)).toEqual({ kind: "active", eventId: "christmas", source: "nearby" });
  });

  it("AE15 the nearest enabled festival within a month opens by default (MFW-159)", () => {
    for (const vercel of ["production", "preview", undefined]) {
      const deps = { env: { VERCEL_ENV: vercel }, constantOverride: null };
      // 1 Dec: Loy Krathong ended 25 Nov 00:00 (6 days ago) beats Christmas (19 days ahead).
      expect(resolveServerActiveEvent(DEC1, deps)).toEqual({ kind: "active", eventId: "loy_krathong", source: "nearby" });
      // 10 Dec: Christmas (about 9.5 days ahead) beats Loy Krathong (15.5 days ago).
      expect(resolveServerActiveEvent(DEC10, deps)).toEqual({ kind: "active", eventId: "christmas", source: "nearby" });
      // The bound is inclusive: a window exactly nearbyMs away opens, one ms farther does not.
      const gap = XMAS_START - DEC10;
      expect(resolveServerActiveEvent(DEC10, { ...deps, nearbyMs: gap })).toMatchObject({ eventId: "christmas" });
      expect(resolveServerActiveEvent(DEC10, { ...deps, nearbyMs: gap - 1 }).kind).toBe("none");
      expect(isServerActiveEvent("loy_krathong", DEC1, deps)).toBe(true);
    }
    // Far from every enabled window: the no-festival screen, as before.
    const far = Date.parse("2026-08-01T12:00:00+07:00");
    expect(resolveServerActiveEvent(far, { env: { VERCEL_ENV: "production" }, constantOverride: null })).toEqual({
      kind: "none",
      nearest: findNearestWindow(far),
    });
    // A tie prefers the upcoming window: 20 days after one window ends and 20 days before the next starts.
    const loyEnd = Date.parse("2026-11-25T00:00:00+07:00");
    const mid = loyEnd + (XMAS_START - loyEnd) / 2;
    expect(resolveServerActiveEvent(mid, { env: {}, constantOverride: null })).toMatchObject({ eventId: "christmas" });
    // Production never opens New Year early through the nearby rule (MFW-152); a preview does.
    const dec31 = Date.parse("2026-12-31T12:00:00+07:00");
    const eve = Date.parse("2026-12-27T23:59:59+07:00");
    expect(resolveServerActiveEvent(eve, { env: { VERCEL_ENV: "preview" }, constantOverride: null })).toMatchObject({ eventId: "new_year" });
    expect(resolveServerActiveEvent(eve, { env: { VERCEL_ENV: "production" }, constantOverride: null })).toEqual({
      kind: "active",
      eventId: "christmas",
      source: "nearby",
    });
    expect(resolveServerActiveEvent(dec31, { env: { VERCEL_ENV: "preview" }, constantOverride: null })).toEqual({
      kind: "active",
      eventId: "new_year",
      source: "date",
    });
  });

  it("AE13 new_year override: non-production opens it, production ignores the env", () => {
    for (const vercel of ["preview", "development", undefined]) {
      const deps = { env: { VERCEL_ENV: vercel, [ENV]: "new_year" }, constantOverride: "loy_krathong" as const };
      expect(resolveServerActiveEvent(DEC1, deps)).toEqual({ kind: "active", eventId: "new_year", source: "override" });
      expect(isServerActiveEvent("new_year", DEC1, deps)).toBe(true);
    }
    const prod = { env: { VERCEL_ENV: "production", [ENV]: "new_year" }, constantOverride: "loy_krathong" as const };
    expect(resolveServerActiveEvent(DEC1, prod)).toEqual(LOY);
    expect(isServerActiveEvent("new_year", DEC1, prod)).toBe(false);
  });

  it("selectActiveEventOverride picks the env value, else the constant", () => {
    expect(selectActiveEventOverride({}, null)).toBeNull();
    expect(selectActiveEventOverride({ [ENV]: " x " }, null)).toBe("x");
    expect(selectActiveEventOverride({ VERCEL_ENV: "production", [ENV]: "x" }, "loy_krathong")).toBe("loy_krathong");
  });
});

const q = (o: PageSearchParams) => Promise.resolve(o);
const ids = (r: { chooser: { options: readonly { eventId: string }[] } | null }) =>
  r.chooser!.options.map((o) => o.eventId);
const current = (r: { chooser: { options: readonly { current: boolean }[] } | null }) =>
  r.chooser!.options.map((o) => o.current);

describe("page active event resolver (MFW-155)", () => {
  it("AE9 production honours the query and renders the chooser (MFW-159); the env stays ignored", async () => {
    for (const vercel of ["production", " production "]) {
      const env = { VERCEL_ENV: vercel, [ENV]: "christmas" };
      const pick = await resolvePageActiveEvent(DEC1, q({ event: "christmas" }), { env, constantOverride: null });
      expect(pick.resolution).toEqual(CHRISTMAS_OVERRIDE);
      expect(ids(pick)).toEqual(["loy_krathong", "christmas"]);
      expect(current(pick)).toEqual([false, true]);
      const none = await resolvePageActiveEvent(DEC1, q({}), { env, constantOverride: null });
      expect(none.resolution).toEqual({ kind: "active", eventId: "loy_krathong", source: "nearby" });
      expect(current(none)).toEqual([true, false]);
      const xmas = await resolvePageActiveEvent(XMAS, q({}), { env, constantOverride: null });
      expect(xmas.resolution).toEqual({ kind: "active", eventId: "christmas", source: "date" });
    }
  });

  it("AE10 the query beats env and constant", async () => {
    for (const vercel of ["preview", "development", undefined]) {
      const deps = { env: { VERCEL_ENV: vercel, [ENV]: "loy_krathong" }, constantOverride: "loy_krathong" as const };
      const r = await resolvePageActiveEvent(DEC1, q({ event: "christmas" }), deps);
      expect(r.resolution).toEqual(CHRISTMAS_OVERRIDE);
      expect(ids(r)).toEqual(["loy_krathong", "christmas", "new_year"]);
      expect(current(r)).toEqual([false, true, false]);
      const back = await resolvePageActiveEvent(
        DEC1,
        q({ event: "loy_krathong" }),
        { env: { VERCEL_ENV: vercel, [ENV]: "christmas" }, constantOverride: "loy_krathong" },
      );
      expect(back.resolution).toEqual(LOY);
    }
  });

  it("AE11 an absent or blank query falls back", async () => {
    for (const query of [{}, { event: "" }, { other: "christmas" }]) {
      const a = await resolvePageActiveEvent(DEC1, q(query), { env: { [ENV]: "christmas" }, constantOverride: "loy_krathong" });
      expect(a.resolution).toEqual(CHRISTMAS_OVERRIDE);
      expect(current(a)).toEqual([false, true, false]);
      const b = await resolvePageActiveEvent(DEC1, q(query), { env: {}, constantOverride: "loy_krathong" });
      expect(b.resolution).toEqual(LOY);
      expect(current(b)).toEqual([true, false, false]);
      const c = await resolvePageActiveEvent(XMAS, q(query), { env: {}, constantOverride: null });
      expect(c.resolution).toEqual({ kind: "active", eventId: "christmas", source: "date" });
      expect(c.chooser).not.toBeNull();
      expect(current(c)).toEqual([false, true, false]);
    }
  });

  it("AE12 unknown, disabled and repeated ids fail closed", async () => {
    const bad: (string | string[])[] = [
      "nope", "halloween", "__proto__", "toString", "Christmas", " christmas", "christmas ", "<b>x</b>",
      ["christmas", "loy_krathong"],
    ];
    for (const event of bad) {
      const r = await resolvePageActiveEvent(DEC1, q({ event }), { env: { [ENV]: "christmas" }, constantOverride: "loy_krathong" });
      expect(r.resolution).toEqual({ kind: "none", nearest: findNearestWindow(DEC1) });
      expect(r.chooser).not.toBeNull();
      expect(current(r).every((c) => !c)).toBe(true);
      if (event === "nope" || event === "<b>x</b>") expect(JSON.stringify(r)).not.toContain(event as string);
    }
  });

  it("AE14 the chooser lists new_year on a preview; production neither lists nor opens it", async () => {
    const deps = { env: { VERCEL_ENV: "preview" }, constantOverride: "loy_krathong" as const };
    const r = await resolvePageActiveEvent(DEC1, q({ event: "new_year" }), deps);
    expect(r.resolution).toEqual({ kind: "active", eventId: "new_year", source: "override" });
    expect(ids(r)).toEqual(["loy_krathong", "christmas", "new_year"]);
    expect(current(r)).toEqual([false, false, true]);

    const prod = await resolvePageActiveEvent(DEC1, q({ event: "new_year" }), { env: { VERCEL_ENV: "production" }, constantOverride: null });
    expect(prod.resolution).toEqual({ kind: "none", nearest: findNearestWindow(DEC1) });
    expect(ids(prod)).toEqual(["loy_krathong", "christmas"]);
    expect(current(prod)).toEqual([false, false]);
  });
});
