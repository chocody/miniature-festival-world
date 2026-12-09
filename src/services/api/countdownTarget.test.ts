// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { COUNTDOWN_TARGET_OVERRIDE_ENV as ENV } from "@/config/countdownOverride.config";
import { resolveCountdownTargetMs } from "./countdownTarget";

const REAL = 1_798_736_400_000;
const OVERRIDE = "2026-12-10T21:00:00+07:00";
const resolve = (env: Record<string, string | undefined>) => resolveCountdownTargetMs({ env });

afterEach(() => vi.unstubAllEnvs());

describe("resolveCountdownTargetMs", () => {
  it("CT1 default is the config target", () => expect(resolve({})).toBe(REAL));
  it("CT2 preview honours the override", () => {
    expect(resolve({ VERCEL_ENV: "preview", [ENV]: OVERRIDE })).toBe(Date.parse(OVERRIDE));
  });
  it("CT3 production ignores it", () => {
    expect(resolve({ VERCEL_ENV: "production", [ENV]: OVERRIDE })).toBe(REAL);
    expect(resolve({ VERCEL_ENV: " production ", [ENV]: OVERRIDE })).toBe(REAL);
  });
  it("CT4 blank is ignored", () => {
    expect(resolve({ [ENV]: "" })).toBe(REAL);
    expect(resolve({ [ENV]: "   " })).toBe(REAL);
  });
  it("CT5 invalid values fail to the real target; padding is trimmed", () => {
    for (const bad of ["tomorrow", "2026-12-10", "2026-12-10T21:00:00", "1765375200000", "2026-13-40T99:00:00Z"]) {
      expect(resolve({ [ENV]: bad }), bad).toBe(REAL);
    }
    expect(resolve({ [ENV]: `  ${OVERRIDE}  ` })).toBe(Date.parse(OVERRIDE));
  });
  it("CT6 no VERCEL_ENV honours the override", () => {
    expect(resolve({ [ENV]: OVERRIDE })).toBe(Date.parse(OVERRIDE));
  });
  it("CT7 default deps read process.env per call", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv(ENV, "");
    expect(resolveCountdownTargetMs()).toBe(REAL);
    vi.stubEnv(ENV, OVERRIDE);
    expect(resolveCountdownTargetMs()).toBe(Date.parse(OVERRIDE));
  });
});
