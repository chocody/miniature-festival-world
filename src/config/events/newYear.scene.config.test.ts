import { describe, expect, it } from "vitest";
import { PINCH_ZOOM_MAX } from "../interaction.config";
import { STAR_MODEL_RADIUS } from "../starModels.config";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import { NEW_YEAR_HERO } from "./newYear.hero.config";
import { NEW_YEAR_PLAZA } from "./newYear.look.config";
import { NEW_YEAR_HERO_ANCHOR, NEW_YEAR_SCULPTURE, NEW_YEAR_SHELL_VIEW, NEW_YEAR_SKY_BACKDROP } from "./newYear.scene.config";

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

  it("NS2 the hero at its largest zoom touches neither the sculpture nor the plinth", () => {
    const s = NEW_YEAR_SCULPTURE;
    const p = s.plinth;
    const g = NEW_YEAR_PLAZA.groundY;
    const half = segmentTextWidth(s.text, s) / 2;
    const textHeight = 2 * s.segmentLength + s.thickness;
    const sculpture: Box = { min: [-half, g + p.height, -s.depth / 2], max: [half, g + p.height + textHeight, s.depth / 2] };
    const plinth: Box = { min: [-half - p.margin, g, -p.depth / 2], max: [half + p.margin, g + p.height, p.depth / 2] };
    const radius = NEW_YEAR_HERO.baseScale * STAR_MODEL_RADIUS * PINCH_ZOOM_MAX;
    expect(sphereBoxDistance(NEW_YEAR_HERO_ANCHOR, sculpture)).toBeGreaterThan(radius);
    expect(sphereBoxDistance(NEW_YEAR_HERO_ANCHOR, plinth)).toBeGreaterThan(radius);
  });
});
