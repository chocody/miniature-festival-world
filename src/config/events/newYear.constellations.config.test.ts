import { describe, expect, it } from "vitest";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import {
  CONSTELLATION_LINE_SEGMENT_CAPACITY,
  NEW_YEAR_CONSTELLATION_LINE_MATERIAL,
  NEW_YEAR_CONSTELLATION_TIERS,
} from "./newYear.constellations.config";
import { NEW_YEAR_BACKGROUND_STAR_MATERIAL } from "./newYear.look.config";

describe("newYear.constellations.config", () => {
  it("NCC1: the lines are off on every tier (MFW-178), frozen at both levels", () => {
    expect(NEW_YEAR_CONSTELLATION_TIERS).toEqual({ HIGH: { lines: false }, MEDIUM: { lines: false }, LOW: { lines: false } });
    expect(Object.isFrozen(NEW_YEAR_CONSTELLATION_TIERS)).toBe(true);
    for (const t of Object.values(NEW_YEAR_CONSTELLATION_TIERS)) expect(Object.isFrozen(t)).toBe(true);
  });

  it("NCC2: the segment capacity is the zone cap minus one", () => {
    expect(CONSTELLATION_LINE_SEGMENT_CAPACITY).toBe(ZONE_ITEM_CAP - 1);
    expect(CONSTELLATION_LINE_SEGMENT_CAPACITY).toBe(79);
  });

  it("NCC3: the line material is the background-star material, opaque-compatible", () => {
    expect(NEW_YEAR_CONSTELLATION_LINE_MATERIAL).toBe(NEW_YEAR_BACKGROUND_STAR_MATERIAL);
    expect(NEW_YEAR_CONSTELLATION_LINE_MATERIAL.vertexColors).not.toBe(true);
    expect(NEW_YEAR_CONSTELLATION_LINE_MATERIAL.flatShading).toBe(false);
  });
});
