// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_EVENT_OVERRIDE_ENV } from "@/config/activeEvent.config";
import { EVENT_FEATURE_FLAGS } from "@/config/featureFlags.config";
import { FESTIVAL_EVENT_IDS } from "@/config/events/types";
import { isServerWritableEvent } from "./activeEvent";

/*
 * MFW-156: the write gate of POST /api/creations. Off production it also accepts what the preview chooser offers, so a preview
 * opened with ?event=christmas can hang; production stays exactly the server's active event.
 */
const DEC10 = Date.parse("2026-12-10T14:00:00+07:00");
const ENV = ACTIVE_EVENT_OVERRIDE_ENV;
const LOY_CONSTANT = { constantOverride: "loy_krathong" as const };

afterEach(() => vi.unstubAllEnvs());

describe("isServerWritableEvent (MFW-156)", () => {
  it("WG1 preview accepts every chooser event while the code constant is Loy Krathong", () => {
    for (const vercel of ["preview", "development", undefined]) {
      const deps = { ...LOY_CONSTANT, env: { VERCEL_ENV: vercel } };
      expect(isServerWritableEvent("loy_krathong", DEC10, deps)).toBe(true);
      expect(isServerWritableEvent("christmas", DEC10, deps)).toBe(true);
      expect(isServerWritableEvent("new_year", DEC10, deps)).toBe(true);
    }
  });

  it("WG2 production accepts every event its chooser offers (MFW-159); the env override and new_year stay out", () => {
    const prod = { ...LOY_CONSTANT, env: { VERCEL_ENV: "production", [ENV]: "new_year" } };
    expect(isServerWritableEvent("loy_krathong", DEC10, prod)).toBe(true);
    expect(isServerWritableEvent("christmas", DEC10, prod)).toBe(true);
    expect(isServerWritableEvent("new_year", DEC10, prod)).toBe(false);
    expect(isServerWritableEvent("halloween", DEC10, prod)).toBe(false);
  });

  it("WG3 disabled events stay closed on preview", () => {
    const deps = { ...LOY_CONSTANT, env: { VERCEL_ENV: "preview" } };
    for (const id of FESTIVAL_EVENT_IDS) {
      if (EVENT_FEATURE_FLAGS[id] === false) expect(isServerWritableEvent(id, DEC10, deps)).toBe(false);
    }
    const off = { ...deps, flags: { ...EVENT_FEATURE_FLAGS, christmas: false } };
    expect(isServerWritableEvent("christmas", DEC10, off)).toBe(false);
  });

  it("WG4 defaults read process.env per call", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv(ENV, "");
    expect(isServerWritableEvent("christmas", DEC10)).toBe(true);
    expect(isServerWritableEvent("new_year", DEC10)).toBe(true);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isServerWritableEvent("christmas", DEC10)).toBe(true);
    expect(isServerWritableEvent("new_year", DEC10)).toBe(false);
  });
});
