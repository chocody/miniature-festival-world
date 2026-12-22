import { describe, expect, it } from "vitest";
import { FESTIVAL_EVENT_IDS } from "./events";
import { newYearConfig } from "./events/newYear.config";
import { EVENT_FEATURE_FLAGS, isEventEnabled, resolveEventFeatureFlags } from "./featureFlags.config";

describe("featureFlags.config", () => {
  it("FF1 enables exactly loy_krathong and christmas outright; new_year opens on production with its window (MFW-152)", () => {
    expect(Object.keys(EVENT_FEATURE_FLAGS).sort()).toEqual([...FESTIVAL_EVENT_IDS].sort());
    const enabled = Object.entries(EVENT_FEATURE_FLAGS).filter(([, v]) => v === true);
    expect(enabled).toEqual([
      ["loy_krathong", true],
      ["christmas", true],
    ]);
    expect(EVENT_FEATURE_FLAGS.new_year).toEqual({ productionFrom: newYearConfig.dateWindows[0].startsAt });
    for (const id of FESTIVAL_EVENT_IDS) {
      if (id === "loy_krathong" || id === "christmas" || id === "new_year") continue;
      expect(EVENT_FEATURE_FLAGS[id], id).toBe(false);
    }
  });

  it("isEventEnabled is true only for own true flags", () => {
    expect(isEventEnabled("loy_krathong")).toBe(true);
    expect(isEventEnabled("christmas")).toBe(true);
    expect(isEventEnabled("new_year")).toBe(false);
    expect(isEventEnabled("unknown")).toBe(false);
    expect(isEventEnabled("__proto__")).toBe(false);
    expect(isEventEnabled("toString")).toBe(false);
    expect(isEventEnabled("christmas", { ...EVENT_FEATURE_FLAGS, christmas: false })).toBe(false);
  });

  it("FF2 resolves non_production by deployment", () => {
    const prod = resolveEventFeatureFlags(true);
    const off = resolveEventFeatureFlags(false);
    expect(Object.keys(prod).sort()).toEqual([...FESTIVAL_EVENT_IDS].sort());
    expect(prod.new_year).toBe(false);
    expect(off.new_year).toBe(true);
    for (const r of [prod, off]) {
      expect(r.loy_krathong).toBe(true);
      expect(r.christmas).toBe(true);
      for (const id of FESTIVAL_EVENT_IDS) {
        if (id === "loy_krathong" || id === "christmas" || id === "new_year") continue;
        expect(r[id], id).toBe(false);
      }
    }
    expect(Object.isFrozen(prod)).toBe(true);
  });

  it("FF3 true and false are absolute; junk values fail closed", () => {
    for (const x of [true, false]) {
      expect(resolveEventFeatureFlags(x, { ...EVENT_FEATURE_FLAGS, new_year: true }).new_year).toBe(true);
      expect(resolveEventFeatureFlags(x, { ...EVENT_FEATURE_FLAGS, new_year: false }).new_year).toBe(false);
      expect(resolveEventFeatureFlags(x, { ...EVENT_FEATURE_FLAGS, new_year: "yes" as never }).new_year).toBe(false);
      expect(resolveEventFeatureFlags(x).loy_krathong).toBe(true);
      expect(resolveEventFeatureFlags(x).christmas).toBe(true);
    }
  });

  it("FF5 an opening: production from its instant on, other deployments always; no time or a broken one stays closed (MFW-152)", () => {
    const opensMs = Date.parse("2026-12-28T00:00:00+07:00");
    const at = (isProduction: boolean, nowMs?: number) => resolveEventFeatureFlags(isProduction, EVENT_FEATURE_FLAGS, nowMs).new_year;
    expect(at(true, opensMs - 1)).toBe(false);
    expect(at(true, opensMs)).toBe(true);
    expect(at(true)).toBe(false);
    expect(at(false)).toBe(true);
    for (const productionFrom of ["", "soon"]) {
      expect(resolveEventFeatureFlags(true, { ...EVENT_FEATURE_FLAGS, new_year: { productionFrom } }, opensMs).new_year).toBe(false);
    }
    const old = { ...EVENT_FEATURE_FLAGS, new_year: "non_production" } as const;
    expect([true, false].map((p) => resolveEventFeatureFlags(p, old, opensMs).new_year)).toEqual([false, true]);
  });

  it("FF4 an unresolved non_production flag is disabled", () => {
    expect(isEventEnabled("new_year")).toBe(false);
    expect(isEventEnabled("new_year", resolveEventFeatureFlags(false))).toBe(true);
    expect(isEventEnabled("new_year", resolveEventFeatureFlags(true))).toBe(false);
    expect(isEventEnabled("__proto__", resolveEventFeatureFlags(false))).toBe(false);
  });
});
