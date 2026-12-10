import { describe, expect, it } from "vitest";
import { PINCH_ZOOM_MAX } from "../interaction.config";
import { STAR_MODEL_RADIUS } from "../starModels.config";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import { NEW_YEAR_HERO } from "./newYear.hero.config";
import { NEW_YEAR_PLAZA } from "./newYear.look.config";
import {
  NEW_YEAR_HERO_ANCHOR,
  NEW_YEAR_SCULPTURE,
  NEW_YEAR_SCULPTURE_SKY,
  NEW_YEAR_SCULPTURE_TEXT_HEIGHT,
  NEW_YEAR_SHELL_VIEW,
  NEW_YEAR_SKY_BACKDROP,
  sculptureSkyPoint,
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

  it("NS2 the hero at its largest zoom does not touch the sky sculpture (MFW-163)", () => {
    const s = NEW_YEAR_SCULPTURE;
    const half = segmentTextWidth(s.text, s) / 2;
    const bottom = NEW_YEAR_PLAZA.groundY + s.plinth.height;
    const lo = sculptureSkyPoint({ x: -half, y: bottom, z: -s.depth / 2 });
    const hi = sculptureSkyPoint({ x: half, y: bottom + NEW_YEAR_SCULPTURE_TEXT_HEIGHT, z: s.depth / 2 });
    const sculpture: Box = { min: [lo.x, lo.y, lo.z], max: [hi.x, hi.y, hi.z] };
    const radius = NEW_YEAR_HERO.baseScale * STAR_MODEL_RADIUS * PINCH_ZOOM_MAX;
    expect(sphereBoxDistance(NEW_YEAR_HERO_ANCHOR, sculpture)).toBeGreaterThan(radius);
  });

  it("NS3 sculptureSkyPoint puts the text bottom centre on NEW_YEAR_SCULPTURE_SKY and scales about it (MFW-163)", () => {
    expect(Object.isFrozen(NEW_YEAR_SCULPTURE_SKY)).toBe(true);
    const p = NEW_YEAR_SCULPTURE_SKY;
    const bottom = NEW_YEAR_PLAZA.groundY + NEW_YEAR_SCULPTURE.plinth.height;
    expect(sculptureSkyPoint({ x: 0, y: bottom, z: 0 })).toEqual({ x: p.x, y: p.bottomY, z: p.z });
    const q = sculptureSkyPoint({ x: 1, y: bottom + 2, z: -0.5 });
    expect(q.x).toBeCloseTo(p.x + p.scale, 12);
    expect(q.y).toBeCloseTo(p.bottomY + 2 * p.scale, 12);
    expect(q.z).toBeCloseTo(p.z - 0.5 * p.scale, 12);
    expect(NEW_YEAR_SCULPTURE_TEXT_HEIGHT).toBeCloseTo(2 * NEW_YEAR_SCULPTURE.segmentLength + NEW_YEAR_SCULPTURE.thickness, 12);
  });
});
