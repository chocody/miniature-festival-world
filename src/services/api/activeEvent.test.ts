// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_EVENT_OVERRIDE_ENV } from "@/config/activeEvent.config";
import { findNearestWindow } from "@/core/events";
import {
  isServerActiveEvent,
  resolvePageActiveEvent,
  resolveServerActiveEvent,
  selectActiveEventOverride,
  type PageSearchParams,
} from "./activeEvent";

const DEC1 = Date.parse("2026-12-01T12:00:00+07:00");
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
      const none = resolveServerActiveEvent(DEC1, { env, constantOverride: null });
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

  it("AE4 the date when neither override is set", () => {
    const envs = [{}, { [ENV]: "" }, { [ENV]: "   " }];
    const cases = [
      ...envs.map((env) => ({ env })),
      { env: { VERCEL_ENV: "production", [ENV]: "christmas" } },
      { env: { VERCEL_ENV: "production" } },
    ];
    for (const { env } of cases) {
      const deps = { env, constantOverride: null };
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

  it("AE8 defaults: the shipped constant forces Loy Krathong", () => {
    vi.stubEnv(ENV, "");
    expect(resolveServerActiveEvent(XMAS)).toEqual(LOY);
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
  it("AE9 production ignores the query", async () => {
    for (const vercel of ["production", " production "]) {
      const env = { VERCEL_ENV: vercel, [ENV]: "christmas" };
      const then = vi.fn();
      const spy = { then } as unknown as Promise<PageSearchParams>;
      expect(await resolvePageActiveEvent(DEC1, spy, { env, constantOverride: "loy_krathong" })).toEqual({
        resolution: LOY,
        chooser: null,
      });
      expect(then).not.toHaveBeenCalled();
      expect(await resolvePageActiveEvent(XMAS, spy, { env, constantOverride: null })).toEqual({
        resolution: { kind: "active", eventId: "christmas", source: "date" },
        chooser: null,
      });
      expect(await resolvePageActiveEvent(DEC1, spy, { env, constantOverride: null })).toEqual({
        resolution: { kind: "none", nearest: findNearestWindow(DEC1) },
        chooser: null,
      });
      expect(then).not.toHaveBeenCalled();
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

  it("AE14 the chooser lists new_year on a preview; production stays closed", async () => {
    const deps = { env: { VERCEL_ENV: "preview" }, constantOverride: "loy_krathong" as const };
    const r = await resolvePageActiveEvent(DEC1, q({ event: "new_year" }), deps);
    expect(r.resolution).toEqual({ kind: "active", eventId: "new_year", source: "override" });
    expect(ids(r)).toEqual(["loy_krathong", "christmas", "new_year"]);
    expect(current(r)).toEqual([false, false, true]);

    const then = vi.fn();
    const spy = { then } as unknown as Promise<PageSearchParams>;
    const prod = await resolvePageActiveEvent(DEC1, spy, { env: { VERCEL_ENV: "production" }, constantOverride: "loy_krathong" });
    expect(prod).toEqual({ resolution: LOY, chooser: null });
    expect(then).not.toHaveBeenCalled();
  });
});
