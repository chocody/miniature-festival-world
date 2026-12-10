// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  NEW_YEAR_SKY,
  NEW_YEAR_SKY_FRAME_VIEW_SIZE,
  SKY_BASE_Y,
  SKY_CENTER_X,
  SKY_MAX_ZONES,
  SKY_PLANE_Z,
  SKY_ROW_PITCH,
  SKY_SLOT_TABLE,
  SKY_SLOT_TABLE_VERSION,
  SKY_SLOT_UV_DENOMINATOR,
  SKY_STAR_HIT_RADIUS,
  SKY_ZONE_HEIGHT,
  SKY_ZONE_WIDTH,
} from "./newYear.sky.config";

const toWorld = ([uq, vq]: readonly [number, number]) =>
  [(uq / SKY_SLOT_UV_DENOMINATOR) * SKY_ZONE_WIDTH, (vq / SKY_SLOT_UV_DENOMINATOR) * SKY_ZONE_HEIGHT] as const;

describe("New Year sky config (MFW-129, DRAFT)", () => {
  it("SC1 slot table: 64 unique integer pairs inside the denominator, denominator a power of two", () => {
    expect(SKY_SLOT_TABLE.length).toBe(64);
    for (const [uq, vq] of SKY_SLOT_TABLE) {
      for (const q of [uq, vq]) {
        expect(Number.isInteger(q), `${uq},${vq}`).toBe(true);
        expect(q, `${uq},${vq}`).toBeGreaterThanOrEqual(1);
        expect(q, `${uq},${vq}`).toBeLessThanOrEqual(SKY_SLOT_UV_DENOMINATOR - 1);
      }
    }
    expect(new Set(SKY_SLOT_TABLE.map(([u, v]) => `${u},${v}`)).size).toBe(64);
    expect(Number.isInteger(Math.log2(SKY_SLOT_UV_DENOMINATOR))).toBe(true);
  });

  it("SC2 every term of world Y is dyadic (exact row shift)", () => {
    expect(Number.isInteger(SKY_ZONE_HEIGHT * 8)).toBe(true);
    expect(Number.isInteger(SKY_ROW_PITCH * 8)).toBe(true);
    expect(Number.isInteger(SKY_BASE_Y * 8)).toBe(true);
    expect(SKY_ROW_PITCH === SKY_ZONE_HEIGHT).toBe(true);
  });

  it("SC3 slot spacing ≥ two hit radii inside a zone and across the zone boundary", () => {
    const pts = SKY_SLOT_TABLE.map(toWorld);
    let inside = Number.POSITIVE_INFINITY;
    let across = Number.POSITIVE_INFINITY;
    for (let a = 0; a < pts.length; a++) {
      for (let b = 0; b < pts.length; b++) {
        if (a < b) inside = Math.min(inside, Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]));
        across = Math.min(across, Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - (pts[b][1] + SKY_ROW_PITCH)));
      }
    }
    expect(inside).toBeGreaterThanOrEqual(2 * SKY_STAR_HIT_RADIUS);
    expect(across).toBeGreaterThanOrEqual(2 * SKY_STAR_HIT_RADIUS);
  });

  it("SC4 NEW_YEAR_SKY wiring and framing", () => {
    expect(NEW_YEAR_SKY).toEqual({
      slotTableVersion: SKY_SLOT_TABLE_VERSION,
      slotUvDenominator: SKY_SLOT_UV_DENOMINATOR,
      slotTable: SKY_SLOT_TABLE,
      zoneWidth: SKY_ZONE_WIDTH,
      zoneHeight: SKY_ZONE_HEIGHT,
      rowPitch: SKY_ROW_PITCH,
      baseY: SKY_BASE_Y,
      centerX: SKY_CENTER_X,
      planeZ: SKY_PLANE_Z,
      maxZones: SKY_MAX_ZONES,
    });
    expect(NEW_YEAR_SKY.slotTable).toBe(SKY_SLOT_TABLE);
    expect(NEW_YEAR_SKY.maxZones).toBe(300);
    expect(NEW_YEAR_SKY_FRAME_VIEW_SIZE).toEqual({ width: 5, height: SKY_ZONE_HEIGHT });
    expect(NEW_YEAR_SKY_FRAME_VIEW_SIZE.width).toBeLessThanOrEqual(SKY_ZONE_WIDTH);
  });

  it("SC5 config objects are frozen", () => {
    expect(Object.isFrozen(NEW_YEAR_SKY)).toBe(true);
    expect(Object.isFrozen(SKY_SLOT_TABLE)).toBe(true);
    for (const pair of SKY_SLOT_TABLE) expect(Object.isFrozen(pair), `${pair[0]},${pair[1]}`).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_SKY_FRAME_VIEW_SIZE)).toBe(true);
  });
});
