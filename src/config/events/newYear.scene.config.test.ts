import { describe, expect, it } from "vitest";
import { PINCH_ZOOM_MAX } from "../interaction.config";
import { STAR_MODEL_RADIUS } from "../starModels.config";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import { NEW_YEAR_HERO } from "./newYear.hero.config";
import { NEW_YEAR_PLAZA } from "./newYear.look.config";
import {
  NEW_YEAR_HERO_ANCHOR,
  NEW_YEAR_SCULPTURE,
  NEW_YEAR_SCULPTURE_SIGN,
  NEW_YEAR_SCULPTURE_TEXT_HEIGHT,
  NEW_YEAR_SHELL_VIEW,
  NEW_YEAR_SKY_BACKDROP,
  sculptureSignPoint,
} from "./newYear.scene.config";

type Box = { min: readonly [number, number, number]; max: readonly [number, number, number] };

function sphereBoxDistance(c: readonly [number, number, number], box: Box): number {
  let d2 = 0;
  for (let i = 0; i < 3; i++) {
    const v = Math.max(box.min[i] - c[i], 0, c[i] - box.max[i]);
    d2 += v * v;
  }
  return Math.sqrt(d2);
}

describe("newYear.scene.config (MFW-135)", () => {
  it("NS1 frozen; text 2027; each corner radius is below half the smallest side", () => {
    for (const o of [NEW_YEAR_SCULPTURE, NEW_YEAR_SCULPTURE.plinth, NEW_YEAR_SKY_BACKDROP, NEW_YEAR_SHELL_VIEW, NEW_YEAR_SHELL_VIEW.target, NEW_YEAR_SHELL_VIEW.frameViewSize, NEW_YEAR_HERO_ANCHOR]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
    expect(NEW_YEAR_SCULPTURE.text).toBe("2027");
    const s = NEW_YEAR_SCULPTURE;
    expect(s.cornerRadius).toBeLessThan(Math.min(s.segmentLength, s.thickness, s.depth) / 2);
    const p = s.plinth;
    const plinthWidth = segmentTextWidth(s.text, s) + 2 * p.margin;
    expect(p.cornerRadius).toBeLessThan(Math.min(plinthWidth, p.height, p.depth) / 2);
    expect(NEW_YEAR_SKY_BACKDROP.groundY).toBe(NEW_YEAR_PLAZA.groundY);
  });

  it("NS2 the hero at its largest zoom touches neither the 2027 sign nor its plinth (MFW-165)", () => {
    const s = NEW_YEAR_SCULPTURE;
    const g = NEW_YEAR_PLAZA.groundY;
    const halfW = segmentTextWidth(s.text, s) / 2 + s.plinth.margin;
    const halfD = Math.max(s.plinth.depth, s.depth) / 2;
    const lo = sculptureSignPoint({ x: -halfW, y: g, z: -halfD });
    const hi = sculptureSignPoint({ x: halfW, y: g + s.plinth.height + NEW_YEAR_SCULPTURE_TEXT_HEIGHT, z: halfD });
    const sign: Box = { min: [lo.x, lo.y, lo.z], max: [hi.x, hi.y, hi.z] };
    const radius = NEW_YEAR_HERO.baseScale * STAR_MODEL_RADIUS * PINCH_ZOOM_MAX;
    expect(sphereBoxDistance(NEW_YEAR_HERO_ANCHOR, sign)).toBeGreaterThan(radius);
  });

  it("NS3 sculptureSignPoint puts the plinth bottom centre on the ground at NEW_YEAR_SCULPTURE_SIGN and scales about it (MFW-165)", () => {
    expect(Object.isFrozen(NEW_YEAR_SCULPTURE_SIGN)).toBe(true);
    const p = NEW_YEAR_SCULPTURE_SIGN;
    const g = NEW_YEAR_PLAZA.groundY;
    expect(sculptureSignPoint({ x: 0, y: g, z: 0 })).toEqual({ x: p.x, y: g, z: p.z });
    const q = sculptureSignPoint({ x: 1, y: g + 2, z: -0.5 });
    expect(q.x).toBeCloseTo(p.x + p.scale, 12);
    expect(q.y).toBeCloseTo(g + 2 * p.scale, 12);
    expect(q.z).toBeCloseTo(p.z - 0.5 * p.scale, 12);
    expect(p.scale).toBeGreaterThan(0);
    expect(p.scale).toBeLessThan(1); // a sign, smaller than the old plaza centrepiece
    // The whole sign stands on the plaza disc, behind its centre (the plaza focus).
    const halfW = (segmentTextWidth(NEW_YEAR_SCULPTURE.text, NEW_YEAR_SCULPTURE) / 2 + NEW_YEAR_SCULPTURE.plinth.margin) * p.scale;
    const halfD = (NEW_YEAR_SCULPTURE.plinth.depth / 2) * p.scale;
    expect(p.z + halfD).toBeLessThan(0);
    expect(Math.hypot(Math.abs(p.x) + halfW, Math.abs(p.z) + halfD)).toBeLessThan(NEW_YEAR_PLAZA.radius);
    expect(NEW_YEAR_SCULPTURE_TEXT_HEIGHT).toBeCloseTo(2 * NEW_YEAR_SCULPTURE.segmentLength + NEW_YEAR_SCULPTURE.thickness, 12);
  });
});
