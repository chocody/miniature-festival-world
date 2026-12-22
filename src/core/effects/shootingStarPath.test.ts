import { describe, expect, it } from "vitest";
import { NEW_YEAR_SHOOTING_STAR_PATH as SPEC } from "@/config/events/newYear.shootingStar.config";
import {
  createShootingStarPath,
  hitsShootingStar,
  planShootingStarPath,
  shootingStarPointAt,
  type ShootingStarObstacle,
  type ShootingStarPath,
} from "./shootingStarPath";

/** A small seeded source (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const box = (left: number, top: number, right: number, bottom: number, soft = false): ShootingStarObstacle => ({ left, top, right, bottom, soft });

/** The HUD as measured in the browser before midnight: festival button, navigator, digits, panel. */
const SCREENS = [
  { name: "360x640", width: 360, floor: 380, hud: [box(12, 12, 80, 56), box(68, 12, 128, 312), box(0, 508, 360, 640), box(148, 100, 348, 356, true)] },
  { name: "390x844", width: 390, floor: 490, hud: [box(12, 12, 80, 56), box(68, 12, 128, 324), box(0, 712, 390, 844), box(148, 136, 378, 420, true)] },
  { name: "1440x900", width: 1440, floor: 530, hud: [box(12, 12, 80, 56), box(68, 12, 128, 324), box(1044, 12, 1428, 146), box(420, 150, 1030, 310, true)] },
] as const;

const samples = (p: ShootingStarPath, n = 60) => Array.from({ length: n + 1 }, (_, i) => shootingStarPointAt(p, i / n, { x: 0, y: 0 }));
const inside = (at: { x: number; y: number }, o: ShootingStarObstacle) => at.x > o.left && at.x < o.right && at.y > o.top && at.y < o.bottom;

describe("shooting star path (MFW-176)", () => {
  for (const s of SCREENS) {
    it(`SP1 ${s.name}: always finds a way, clear of the HUD, the digits, the hills and the edges, going down either side`, () => {
      const random = seeded(7);
      let right = 0;
      for (let i = 0; i < 300; i++) {
        const p = createShootingStarPath();
        expect(planShootingStarPath(p, s.width, s.floor, s.hud, SPEC, random)).toBe(true);
        for (const at of samples(p)) {
          expect(s.hud.some((o) => inside(at, o))).toBe(false);
          expect(at.x).toBeGreaterThan(0);
          expect(at.x).toBeLessThan(s.width);
          expect(at.y).toBeGreaterThan(0);
          expect(at.y).toBeLessThan(s.floor);
        }
        expect(p.dy).toBeGreaterThan(0);
        expect(Math.hypot(p.dx, p.dy)).toBeGreaterThanOrEqual(SPEC.length.min - 1);
        if (p.dx > 0) right++;
      }
      expect(right).toBeGreaterThan(30);
      expect(right).toBeLessThan(270);
    });
  }

  it("SP2 goes behind the digits only when there is no other way, and never over the rest of the HUD", () => {
    const hud = [box(0, 0, 130, 300), box(445, 0, 844, 150), box(130, 0, 445, 230, true)]; // a landscape phone
    const p = createShootingStarPath();
    expect(planShootingStarPath(p, 844, 230, hud, SPEC, seeded(3))).toBe(true);
    for (const at of samples(p)) expect(hud.slice(0, 2).some((o) => inside(at, o))).toBe(false);
  });

  it("SP3 no room: no star", () => {
    expect(planShootingStarPath(createShootingStarPath(), 390, 844, [box(0, 0, 390, 844)], SPEC, seeded(1))).toBe(false);
    expect(planShootingStarPath(createShootingStarPath(), 390, 30, [], SPEC, seeded(1))).toBe(false);
  });

  it("SP4 a tap counts within the radius of the stretch, not beyond it", () => {
    const p = { x0: 100, y0: 100, dx: 200, dy: 0, bow: 0 };
    expect(hitsShootingStar(p, 0.5, 0.75, 200, 147, 48)).toBe(true);
    expect(hitsShootingStar(p, 0.5, 0.75, 200, 149, 48)).toBe(false);
    expect(hitsShootingStar(p, 0.5, 0.75, 297, 100, 48)).toBe(true); // ahead of the head at x = 250
    expect(hitsShootingStar(p, 0.5, 0.75, 299, 100, 48)).toBe(false);
    expect(hitsShootingStar(p, 0.5, 0.75, 151, 100, 48)).toBe(false); // the tail end is at 200 - 48 = 152
    expect(hitsShootingStar(p, 0, 0, 100, 140, 48)).toBe(true); // just set off
  });
});
