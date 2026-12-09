/*
 * MFW-135: seven-segment layout of a digit string (the New Year clay "2027"). Pure and three-free; not in the `@/core/world` barrel.
 * Segment letters follow the usual convention: a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle.
 */

export interface SegmentDigitSpec {
  readonly segmentLength: number; // L: length of one bar
  readonly thickness: number; // T: thickness of one bar
  readonly digitGap: number; // space between two digits
}

/** One bar: its centre (the text's bottom is y = 0, its centre x = 0) and whether it stands upright (rotated π/2 about Z). */
export interface SegmentPlacement {
  readonly x: number;
  readonly y: number;
  readonly vertical: boolean;
}

/** Digit → its lit segments, letters sorted. */
export const SEGMENT_DIGIT_MASKS: Readonly<Record<string, string>> = Object.freeze({
  "0": "abcdef",
  "1": "bc",
  "2": "abdeg",
  "3": "abcdg",
  "4": "bcfg",
  "5": "acdfg",
  "6": "acdefg",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
});

function assertDigits(text: string): void {
  if (text.length === 0 || !/^[0-9]+$/.test(text)) throw new RangeError(`not a digit string: ${JSON.stringify(text)}`);
}

/** Width of the whole text: n·(L + T) + (n − 1)·gap. Throws RangeError for an empty or non-digit string. */
export function segmentTextWidth(text: string, spec: SegmentDigitSpec): number {
  assertDigits(text);
  const n = text.length;
  return n * (spec.segmentLength + spec.thickness) + (n - 1) * spec.digitGap;
}

/**
 * Bar centres of every lit segment: digits left to right, then segments in mask-letter order. The text is centred on x = 0 with its
 * bottom at y = 0. Frozen. Throws RangeError for an empty or non-digit string. Allocates (call once at creation).
 */
export function segmentDigitLayout(text: string, spec: SegmentDigitSpec): readonly SegmentPlacement[] {
  const width = segmentTextWidth(text, spec);
  const L = spec.segmentLength;
  const T = spec.thickness;
  const W = L + T;
  const out: SegmentPlacement[] = [];
  for (let i = 0; i < text.length; i++) {
    const cx = -width / 2 + W / 2 + i * (W + spec.digitGap);
    for (const s of SEGMENT_DIGIT_MASKS[text[i]]) {
      switch (s) {
        case "a":
          out.push(Object.freeze({ x: cx, y: 2 * L + T / 2, vertical: false }));
          break;
        case "b":
          out.push(Object.freeze({ x: cx + L / 2, y: 1.5 * L + T / 2, vertical: true }));
          break;
        case "c":
          out.push(Object.freeze({ x: cx + L / 2, y: 0.5 * L + T / 2, vertical: true }));
          break;
        case "d":
          out.push(Object.freeze({ x: cx, y: T / 2, vertical: false }));
          break;
        case "e":
          out.push(Object.freeze({ x: cx - L / 2, y: 0.5 * L + T / 2, vertical: true }));
          break;
        case "f":
          out.push(Object.freeze({ x: cx - L / 2, y: 1.5 * L + T / 2, vertical: true }));
          break;
        case "g":
          out.push(Object.freeze({ x: cx, y: L + T / 2, vertical: false }));
          break;
        default:
          throw new RangeError(`unknown segment ${s}`);
      }
    }
  }
  return Object.freeze(out);
}
