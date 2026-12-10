import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_FLICK } from "@/config/events/newYear.send.config";
import { classifyFlick, type FlickSample } from "./flick";

const START: FlickSample = { x: 100, y: 500, timeMs: 0 };
const at = (x: number, y: number, timeMs: number): FlickSample => ({ x, y, timeMs });
const run = (end: FlickSample, start: FlickSample = START) => classifyFlick(start, end, NEW_YEAR_FLICK);
const tanDeg = (deg: number) => Math.tan((deg * Math.PI) / 180);

describe("classifyFlick (MFW-141)", () => {
  it("FL1 up: 100 px up in 100 ms → FLICK_UP", () => {
    expect(run(at(100, 400, 100))).toBe("FLICK_UP");
  });

  it("FL2 sideways: 100 px right in 100 ms → OFF_ANGLE", () => {
    expect(run(at(200, 500, 100))).toBe("OFF_ANGLE");
  });

  it("FL3 too short: 30 px up → TOO_SHORT", () => {
    expect(run(at(100, 470, 10))).toBe("TOO_SHORT");
  });

  it("FL4 too slow: 100 px up in 1 s → TOO_SLOW", () => {
    expect(run(at(100, 400, 1000))).toBe("TOO_SLOW");
  });

  it("FL5 straight down is OFF_ANGLE; a short downward move is TOO_SHORT", () => {
    expect(run(at(100, 600, 100))).toBe("OFF_ANGLE");
    expect(run(at(100, 520, 100))).toBe("TOO_SHORT");
  });

  it("FL6 34.9° on either side is FLICK_UP; 35.1° is OFF_ANGLE", () => {
    for (const sign of [1, -1]) {
      expect(run(at(100 + sign * 100 * tanDeg(34.9), 400, 100))).toBe("FLICK_UP");
      expect(run(at(100 + sign * 100 * tanDeg(35.1), 400, 100))).toBe("OFF_ANGLE");
    }
  });

  it("FL7 inclusive bounds: 44 px is long enough, 43.9 is not; 0.3 px/ms is fast enough, slower is not", () => {
    expect(run(at(100, 500 - 44, 10))).toBe("FLICK_UP");
    expect(run(at(100, 500 - 43.9, 10))).toBe("TOO_SHORT");
    expect(run(at(100, 500 - 60, 200))).toBe("FLICK_UP");
    expect(run(at(100, 500 - 60, 201))).toBe("TOO_SLOW");
  });

  it("FL8 dt 0, a negative dt or a NaN field → INVALID", () => {
    expect(run(at(100, 400, 0))).toBe("INVALID");
    expect(run(at(100, 400, -5))).toBe("INVALID");
    expect(run(at(100, 400, 100), at(Number.NaN, 500, 0))).toBe("INVALID");
    expect(run(at(Number.NaN, 400, 100))).toBe("INVALID");
  });

  it("is pure: no three, no React, no frame hook", () => {
    const src = readFileSync(join(process.cwd(), "src/core/interaction/flick.ts"), "utf8");
    expect(src).not.toMatch(/from "three"/);
    expect(src).not.toMatch(/from "react"/);
    expect(src).not.toMatch(/useFrame/);
  });
});
