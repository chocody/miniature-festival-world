// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_EVENT_OVERRIDE_ENV, DEFAULT_EVENT_NEARBY_MS } from "@/config/activeEvent.config";
import { newYearConfig } from "@/config/events/newYear.config";
import { EVENT_FEATURE_FLAGS } from "@/config/featureFlags.config";
import { describeFestivalWindow } from "@/core/events";
import { isServerActiveEvent, resolveServerActiveEvent, type ServerActiveEventDeps } from "./activeEvent";

const PREVIEW = { VERCEL_ENV: "preview" };
const PROD = { VERCEL_ENV: "production" };
const FLAG_ON = { ...EVENT_FEATURE_FLAGS, new_year: true };

const CHRISTMAS_LAST = "2026-12-26T23:59:00+07:00";
const HANDOVER = "2026-12-27T12:00:00+07:00";
const NY_START = "2026-12-28T00:00:00+07:00";

afterEach(() => vi.useRealTimers());

/**
 * Resolves at a fake clock instant; the constant is bypassed (`null`, the 16.30 state). The strict window rule
 * (`nearbyMs: 0`) unless the caller passes one: NY7 covers the MFW-159 nearby default.
 */
function at(iso: string, deps: Omit<ServerActiveEventDeps, "constantOverride">) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  const full = { nearbyMs: 0, ...deps, constantOverride: null };
  return { resolution: resolveServerActiveEvent(Date.now(), full), isNewYear: isServerActiveEvent("new_year", Date.now(), full) };
}

describe("New Year resolution (MFW-127)", () => {
  it("NY1 production keeps New Year closed on 28 Dec", () => {
    for (const iso of ["2026-12-28T12:00:00+07:00", NY_START]) {
      const { resolution, isNewYear } = at(iso, { env: PROD });
      expect(resolution.kind).toBe("none");
      expect(resolution.kind === "none" && resolution.nearest?.eventId).toBe("new_year");
      expect(isNewYear).toBe(false);
    }
  });

  it("NY2 a preview opens New Year by date and by override", () => {
    expect(at(NY_START, { env: PREVIEW }).resolution).toEqual({ kind: "active", eventId: "new_year", source: "date" });
    const early = at("2026-12-01T12:00:00+07:00", { env: { ...PREVIEW, [ACTIVE_EVENT_OVERRIDE_ENV]: "new_year" } });
    expect(early.resolution).toEqual({ kind: "active", eventId: "new_year", source: "override" });
  });

  it("NY3 hand-over on a preview", () => {
    expect(at(CHRISTMAS_LAST, { env: PREVIEW }).resolution).toEqual({ kind: "active", eventId: "christmas", source: "date" });
    const calm = at(HANDOVER, { env: PREVIEW }).resolution;
    expect(calm.kind).toBe("none");
    if (calm.kind !== "none" || calm.nearest === null) throw new Error("expected a nearest window");
    expect(calm.nearest.eventId).toBe("new_year");
    expect(calm.nearest.window).toEqual(newYearConfig.dateWindows[0]);
    expect(describeFestivalWindow(calm.nearest).datesLabel).toBe("28 ธ.ค. 2026 – 5 ม.ค. 2027");
    expect(at(NY_START, { env: PREVIEW }).resolution).toEqual({ kind: "active", eventId: "new_year", source: "date" });
  });

  it("NY4 hand-over on production with the flag switched on (17.27 state)", () => {
    const deps = { env: PROD, flags: FLAG_ON };
    expect(at(CHRISTMAS_LAST, deps).resolution).toEqual({ kind: "active", eventId: "christmas", source: "date" });
    const calm = at(HANDOVER, deps).resolution;
    expect(calm.kind).toBe("none");
    expect(calm.kind === "none" && calm.nearest?.eventId).toBe("new_year");
    expect(at(NY_START, deps).resolution).toEqual({ kind: "active", eventId: "new_year", source: "date" });
  });

  it("NY5 hand-over on production with the shipped flags", () => {
    const deps = { env: PROD };
    expect(at(CHRISTMAS_LAST, deps).resolution).toEqual({ kind: "active", eventId: "christmas", source: "date" });
    for (const iso of [HANDOVER, NY_START]) {
      const r = at(iso, deps).resolution;
      expect(r.kind).toBe("none");
      expect(r.kind === "none" && r.nearest?.eventId).toBe("new_year");
    }
  });

  it("NY6 the window ends at 6 Jan 00:00", () => {
    const deps = { env: PROD, flags: FLAG_ON };
    expect(at("2027-01-05T23:59:59+07:00", deps).resolution).toEqual({ kind: "active", eventId: "new_year", source: "date" });
    expect(at("2027-01-06T00:00:00+07:00", deps).resolution.kind).toBe("none");
  });

  it("NY7 with the nearby default (MFW-159) the gaps open the nearest enabled festival", () => {
    const nearby = { nearbyMs: DEFAULT_EVENT_NEARBY_MS };
    // Hand-over noon: Christmas ended 12 h ago, New Year starts in 12 h; the tie goes to the upcoming one where enabled.
    expect(at(HANDOVER, { env: PREVIEW, ...nearby }).resolution).toEqual({ kind: "active", eventId: "new_year", source: "nearby" });
    expect(at(HANDOVER, { env: PROD, ...nearby }).resolution).toEqual({ kind: "active", eventId: "christmas", source: "nearby" });
    expect(at(NY_START, { env: PROD, ...nearby }).isNewYear).toBe(false);
  });
});
