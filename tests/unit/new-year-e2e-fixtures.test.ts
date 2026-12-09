// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newYearConfig, newYearCountdownConfig } from "../../src/config/events/newYear.config";
import {
  NEW_YEAR_SKY,
  SKY_SLOT_TABLE,
  SKY_SLOT_UV_DENOMINATOR,
} from "../../src/config/events/newYear.sky.config";
import { resolveEventFeatureFlags } from "../../src/config/featureFlags.config";
import { STAR_DESIGN_IDS } from "../../src/config/starDesigns.config";
import { ZONE_ID_MIN, ZONE_ITEM_CAP } from "../../src/config/world.config";
import { parsePersistableCoord } from "../../src/core/coordinates/validateCoord";
import {
  isSkyZoneId,
  nearestFreeSkySlot,
  skySlotKey,
  skyZoneCapacity,
  snapToSkySlot,
} from "../../src/core/world/constellationSky";
import { parseStarAppearance } from "../../src/core/customization/starAppearance";
import { CREATIONS_API_PATH, TIME_API_PATH, ZONES_API_PATH } from "../../src/services/api/apiPaths";
import { PUBLIC_CREATION_KEYS } from "../../src/services/api/creationTypes";
import { fetchZoneDirectory, fetchZoneItems } from "../../src/services/api/zoneClient";
import {
  NEW_YEAR_E2E_CREATED_AT,
  NEW_YEAR_E2E_CREATIONS_PATH,
  NEW_YEAR_E2E_DIRECTORY,
  NEW_YEAR_E2E_EVENT_ID,
  NEW_YEAR_E2E_FIRST_ZONE,
  NEW_YEAR_E2E_FULL_ZONE_ID,
  NEW_YEAR_E2E_SERVER_NOW,
  NEW_YEAR_E2E_SLOT_TABLE,
  NEW_YEAR_E2E_SLOT_UV_DENOMINATOR,
  NEW_YEAR_E2E_STAR_DESIGNS,
  NEW_YEAR_E2E_TIME_PATH,
  NEW_YEAR_E2E_ZONE_CAPACITY,
  NEW_YEAR_E2E_ZONE_COUNT,
  NEW_YEAR_E2E_ZONE_LIMIT,
  NEW_YEAR_E2E_ZONES_PATH,
  makeNewYearDirectoryBody,
  makeNewYearFullZoneBody,
  makeNewYearStarItem,
  makeNewYearTimeBody,
  makeNewYearZoneBody,
  newYearE2eItemId,
} from "../e2e/fixtures/newYearFixtures";

function fakeFetch(body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
}

describe("new-year e2e fixtures", () => {
  it("NF1: the literals match the app", () => {
    expect(NEW_YEAR_E2E_EVENT_ID).toBe(newYearConfig.id);
    expect(resolveEventFeatureFlags(false).new_year).toBe(true);
    expect(resolveEventFeatureFlags(true).new_year).toBe(false);
    expect(NEW_YEAR_E2E_FIRST_ZONE).toBe(ZONE_ID_MIN);
    expect(NEW_YEAR_E2E_ZONE_LIMIT).toBe(ZONE_ITEM_CAP);
    expect(NEW_YEAR_E2E_ZONES_PATH).toBe(ZONES_API_PATH);
    expect(NEW_YEAR_E2E_CREATIONS_PATH).toBe(CREATIONS_API_PATH);
    expect(NEW_YEAR_E2E_TIME_PATH).toBe(TIME_API_PATH);
    expect(NEW_YEAR_E2E_ZONE_COUNT).toBe(6);
    expect(isSkyZoneId(NEW_YEAR_SKY, 6)).toBe(true);
    expect(NEW_YEAR_E2E_FULL_ZONE_ID).toBe(6);
    const win = newYearConfig.dateWindows[0];
    for (const iso of [NEW_YEAR_E2E_CREATED_AT, NEW_YEAR_E2E_SERVER_NOW]) {
      expect(Date.parse(iso)).toBeGreaterThanOrEqual(Date.parse(win.startsAt));
      expect(Date.parse(iso)).toBeLessThan(Date.parse(win.endsAt));
    }
  });

  it("NF2: the sky literals match the app", () => {
    expect(NEW_YEAR_E2E_SLOT_TABLE).toEqual(SKY_SLOT_TABLE);
    expect(Object.isFrozen(NEW_YEAR_E2E_SLOT_TABLE)).toBe(true);
    expect(NEW_YEAR_E2E_SLOT_UV_DENOMINATOR).toBe(SKY_SLOT_UV_DENOMINATOR);
    expect(NEW_YEAR_E2E_ZONE_CAPACITY).toBe(skyZoneCapacity(NEW_YEAR_SKY));
    expect(NEW_YEAR_E2E_ZONE_CAPACITY).toBeLessThanOrEqual(ZONE_ITEM_CAP);
    expect(NEW_YEAR_E2E_STAR_DESIGNS).toEqual([...STAR_DESIGN_IDS]);
  });

  it("NF3: the directory fixture is frozen and the client accepts it", async () => {
    expect(NEW_YEAR_E2E_DIRECTORY).toEqual({ eventId: "new_year", zoneCount: 6 });
    expect(Object.isFrozen(NEW_YEAR_E2E_DIRECTORY)).toBe(true);
    const res = await fetchZoneDirectory("new_year", { fetch: fakeFetch(NEW_YEAR_E2E_DIRECTORY) });
    expect(res).toEqual({ ok: true, zoneCount: 6 });
  });

  it("NF4: the full zone fills every slot and passes the app parsers", async () => {
    const body = makeNewYearFullZoneBody();
    const cap = NEW_YEAR_E2E_ZONE_CAPACITY;
    expect(body.zoneId).toBe(6);
    expect(body.limit).toBe(80);
    expect(body.items.length).toBe(cap);
    const res = await fetchZoneItems("new_year", 6, { fetch: fakeFetch(body) });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.items.length).toBe(cap);
    const coords: { mode: "PLANAR_ZONE"; u: number; v: number }[] = [];
    for (const item of body.items) {
      expect(Object.keys(item)).toEqual([...PUBLIC_CREATION_KEYS]);
      expect(parsePersistableCoord(item.coord).ok).toBe(true);
      expect(item.coord.mode).toBe("PLANAR_ZONE");
      expect(parseStarAppearance(item.appearance).ok).toBe(true);
      expect(snapToSkySlot(NEW_YEAR_SKY, item.coord)).toEqual(item.coord);
      coords.push(item.coord);
    }
    expect(new Set(coords.map(skySlotKey)).size).toBe(cap);
    expect(new Set(body.items.map((i) => i.id)).size).toBe(cap);
    expect(nearestFreeSkySlot(NEW_YEAR_SKY, { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 }, coords)).toBeNull();
  });

  it("NF5: partial zones", async () => {
    const empty = makeNewYearZoneBody(1);
    expect(empty.items).toEqual([]);
    expect(await fetchZoneItems("new_year", 1, { fetch: fakeFetch(empty) })).toEqual({ ok: true, items: [] });
    expect(makeNewYearZoneBody(6, 3).items.map((i) => i.id)).toEqual([0, 1, 2].map((s) => newYearE2eItemId(6, s)));
    expect(makeNewYearFullZoneBody(2).zoneId).toBe(2);
  });

  it("NF6: bad arguments throw RangeError", () => {
    for (const bad of [0, -1, 1.5, NaN]) {
      expect(() => makeNewYearDirectoryBody(bad)).toThrow(RangeError);
      expect(() => makeNewYearZoneBody(bad)).toThrow(RangeError);
      expect(() => makeNewYearStarItem(bad, 0)).toThrow(RangeError);
    }
    for (const bad of [-1, 1.5, NEW_YEAR_E2E_ZONE_CAPACITY + 1]) {
      expect(() => makeNewYearZoneBody(1, bad)).toThrow(/count/);
    }
    for (const bad of [-1, NEW_YEAR_E2E_ZONE_CAPACITY, 0.5]) {
      expect(() => makeNewYearStarItem(1, bad)).toThrow(RangeError);
    }
    expect(makeNewYearDirectoryBody(3).zoneCount).toBe(3);
  });

  it("NF7: the time body", () => {
    expect(makeNewYearTimeBody()).toEqual({ now: NEW_YEAR_E2E_SERVER_NOW });
    expect(Object.keys(makeNewYearTimeBody())).toEqual(["now"]);
    expect(NEW_YEAR_E2E_SERVER_NOW).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Date.parse(NEW_YEAR_E2E_SERVER_NOW) + 60_000).toBe(Date.parse(newYearCountdownConfig.countdownTargetAt));
    for (const bad of ["2026-12-31", "2027-01-01T00:00:00+07:00", "nope"]) {
      expect(() => makeNewYearTimeBody(bad)).toThrow(RangeError);
    }
  });
});
