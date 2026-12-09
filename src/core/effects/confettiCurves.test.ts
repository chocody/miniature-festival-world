// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_CONFETTI_LOOK as LOOK } from "@/config/events/newYear.fx.config";
import {
  CONFETTI_SEED_STRIDE,
  confettiDurationMs,
  confettiSeedsInto,
  createConfettiPieceFrame,
  writeConfettiPieceAt,
} from "./confettiCurves";

const PIECES = 16;
const seeds = confettiSeedsInto(PIECES, new Float32Array(CONFETTI_SEED_STRIDE * PIECES));
const frameAt = (ageMs: number, reducedMotion: boolean, piece = 0) =>
  ({ ...writeConfettiPieceAt(ageMs, reducedMotion, LOOK, seeds, piece, createConfettiPieceFrame()) });
const life = LOOK.durationMs - LOOK.startStaggerMs;

describe("confettiCurves (MFW-149)", () => {
  it("CC1 the seeds are deterministic and in [0, 1); bad counts and short arrays throw RangeError", () => {
    const again = confettiSeedsInto(PIECES, new Float32Array(CONFETTI_SEED_STRIDE * PIECES));
    expect(Array.from(again)).toEqual(Array.from(seeds));
    for (const v of seeds) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(() => confettiSeedsInto(2, new Float32Array(7))).toThrow(RangeError);
    expect(() => confettiSeedsInto(-1, new Float32Array(8))).toThrow(RangeError);
    expect(() => confettiSeedsInto(1.5, new Float32Array(8))).toThrow(RangeError);
    expect(() => confettiSeedsInto(0, new Float32Array(0))).not.toThrow();
  });

  it("CC2 normal motion: delayed start, falls from dropHeight, full size mid-fall, shrinks at the end, done at durationMs", () => {
    const piece = 0;
    const d = seeds[CONFETTI_SEED_STRIDE * piece + 2];
    expect(d).toBeGreaterThan(0);
    const start = d * LOOK.startStaggerMs;
    const before = frameAt(start - 1, false, piece);
    expect(before.size).toBe(0);
    expect(before.done).toBe(false);
    const at0 = frameAt(start, false, piece);
    expect(at0.dy).toBeCloseTo(LOOK.dropHeight, 9);
    expect(at0.done).toBe(false);
    const a = frameAt(start + 500, false, piece).dy;
    const b = frameAt(start + 1000, false, piece).dy;
    expect(a).toBeLessThan(at0.dy);
    expect(b).toBeLessThan(a);
    expect(frameAt(start + 0.5 * life, false, piece).size).toBeCloseTo(LOOK.pieceSize, 9);
    expect(frameAt(start + 0.9 * life, false, piece).size).toBeCloseTo(LOOK.pieceSize * 0.5, 9);
    const done = frameAt(LOOK.durationMs, false, piece);
    expect(done.done).toBe(true);
    expect(done.size).toBe(0);
  });

  it("CC3 reduced motion: one static frame for the whole hold, then done", () => {
    const hold = LOOK.reducedMotionHoldMs;
    for (let p = 0; p < PIECES; p++) {
      const first = frameAt(0, true, p);
      expect(first.done).toBe(false);
      expect(first.size).toBe(LOOK.pieceSize);
      expect(frameAt(300, true, p)).toEqual(first);
      expect(frameAt(hold - 1, true, p)).toEqual(first);
      expect(frameAt(hold, true, p).done).toBe(true);
      expect(frameAt(-1, true, p).done).toBe(true);
    }
  });

  it("CC4 confettiDurationMs: 2 600 normal, 900 reduced", () => {
    expect(confettiDurationMs(LOOK, false)).toBe(2_600);
    expect(confettiDurationMs(LOOK, true)).toBe(900);
  });
});
