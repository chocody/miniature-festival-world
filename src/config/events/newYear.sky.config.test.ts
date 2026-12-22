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
  SKY_STAR_CLEARANCE,
  SKY_STAR_HIT_RADIUS,
  SKY_ZONE_HEIGHT,
  SKY_ZONE_WIDTH,
} from "./newYear.sky.config";

const toWorld = ([uq, vq]: readonly [number, number]) =>
  [(uq / SKY_SLOT_UV_DENOMINATOR) * SKY_ZONE_WIDTH, (vq / SKY_SLOT_UV_DENOMINATOR) * SKY_ZONE_HEIGHT] as const;

describe("New Year sky config (MFW-129, DRAFT)", () => {
  it("SC1 slot table: 56 unique integer pairs inside the denominator, denominator a power of two", () => {
    expect(SKY_SLOT_TABLE.length).toBe(56);
    for (const [uq, vq] of SKY_SLOT_TABLE) {
      for (const q of [uq, vq]) {
        expect(Number.isInteger(q), `${uq},${vq}`).toBe(true);
        expect(q, `${uq},${vq}`).toBeGreaterThanOrEqual(1);
        expect(q, `${uq},${vq}`).toBeLessThanOrEqual(SKY_SLOT_UV_DENOMINATOR - 1);
      }
    }
    expect(new Set(SKY_SLOT_TABLE.map(([u, v]) => `${u},${v}`)).size).toBe(56);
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
      starClearance: SKY_STAR_CLEARANCE,
    });
    expect(SKY_STAR_CLEARANCE).toBeGreaterThanOrEqual(2 * SKY_STAR_HIT_RADIUS);
    expect(SKY_STAR_CLEARANCE * 72 * Math.cos((20 * Math.PI) / 180)).toBeGreaterThanOrEqual(44);
    expect(NEW_YEAR_SKY.slotTable).toBe(SKY_SLOT_TABLE);
    expect(NEW_YEAR_SKY.maxZones).toBe(300);
    expect(NEW_YEAR_SKY_FRAME_VIEW_SIZE).toEqual({ width: 5, height: SKY_ZONE_HEIGHT });
    expect(NEW_YEAR_SKY_FRAME_VIEW_SIZE.width).toBeLessThanOrEqual(SKY_ZONE_WIDTH);
  });

  it("SC6 the table is the documented scatter: seed 2027 makes it again (MFW-178)", () => {
    let a = 2027;
    const rng = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const [W, H, D] = [SKY_ZONE_WIDTH, SKY_ZONE_HEIGHT, SKY_SLOT_UV_DENOMINATOR];
    const kept: (readonly [number, number])[] = [];
    while (kept.length < 56) {
      const uq = Math.round(((0.45 + rng() * (W - 0.9)) / W) * D);
      const vq = Math.round(((0.6 + rng() * (5.34 - 0.6)) / H) * D);
      const [x, y] = toWorld([uq, vq]);
      const near = kept.some((k) => [-H, 0, H].some((up) => Math.hypot(toWorld(k)[0] - x, toWorld(k)[1] + up - y) < 0.8));
      if (!near) kept.push([uq, vq]);
    }
    expect(SKY_SLOT_TABLE).toEqual(kept);
  });

  it("SC7 no rows, no columns, no clump, no hole: uneven gaps over the whole zone (MFW-178)", () => {
    const pts = SKY_SLOT_TABLE.map(toWorld);
    // Rows or columns: a grid's coordinates fall on a few values; here no thin strip across the zone holds more than a few stars.
    const inStrip = (axis: 0 | 1, from: number, width: number) => pts.filter((p) => p[axis] >= from && p[axis] < from + width).length;
    for (let y = 0; y < SKY_ZONE_HEIGHT; y += 0.05) expect(inStrip(1, y, 0.2), `row at ${y}`).toBeLessThanOrEqual(7);
    for (let x = 0; x < SKY_ZONE_WIDTH; x += 0.05) expect(inStrip(0, x, 0.2), `column at ${x}`).toBeLessThanOrEqual(4);
    // Uneven gaps: the nearest-neighbour distances differ widely.
    const gaps = pts.map((p, i) => Math.min(...pts.filter((_, j) => j !== i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(1.3);
    // Even cover: every quarter of the width and half of the height holds its share.
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 2; r++) {
        const [w, h] = [SKY_ZONE_WIDTH / 4, SKY_ZONE_HEIGHT / 2];
        const n = pts.filter(([x, y]) => x >= c * w && x < (c + 1) * w && y >= r * h && y < (r + 1) * h).length;
        expect(n, `cell ${c},${r}`).toBeGreaterThanOrEqual(5);
        expect(n, `cell ${c},${r}`).toBeLessThanOrEqual(9);
      }
    }
  });

  it("SC5 config objects are frozen", () => {
    expect(Object.isFrozen(NEW_YEAR_SKY)).toBe(true);
    expect(Object.isFrozen(SKY_SLOT_TABLE)).toBe(true);
    for (const pair of SKY_SLOT_TABLE) expect(Object.isFrozen(pair), `${pair[0]},${pair[1]}`).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_SKY_FRAME_VIEW_SIZE)).toBe(true);
  });
});
