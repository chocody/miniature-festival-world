import { hexToSrgb, SRGB_CHANNEL_MAX, srgbToLinear } from "@/core/math/relativeLuminance";

/*
 * MFW-172 (story 17-35): the New Year night backdrop as one vertex-coloured mesh: the sky gradient with the horizon glow painted in,
 * and the hill ridges as strips just in front of it. Pure and three-free; not in the `@/core/world` barrel. Allocates: call on a tier
 * change only.
 */

export interface NightSkyStop {
  readonly y: number;
  readonly color: string;
}

export interface NightGlow {
  readonly color: string;
  readonly y: number;
  readonly strength: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly exponent: number;
}

export interface NightHill {
  /** Hill z = planeZ − this. */
  readonly depthOffset: number;
  readonly base: number;
  readonly amplitude: number;
  readonly ripple: number;
  readonly frequency: number;
  readonly rippleFrequency: number;
  readonly phase: number;
  readonly crest: string;
  readonly foot: string;
}

export interface NightSkySpec {
  readonly stops: readonly NightSkyStop[];
  readonly glow: NightGlow;
  /** Back to front. */
  readonly hills: readonly NightHill[];
}

export interface NightSkyMeshSpec {
  readonly left: number;
  readonly right: number;
  readonly groundY: number;
  readonly centerX: number;
  /** z of the sky, and the plane the hills' depthOffset counts from. */
  readonly skyZ: number;
  readonly planeZ: number;
  /** Rows of the glow band (skyColumns columns) and of the plain sky above it (one column). A last row follows at the sky's top. */
  readonly glowRows: readonly number[];
  readonly upperRows: readonly number[];
  readonly skyColumns: number;
  readonly hillColumns: number;
  /** > 1: columns are closer together in the middle. */
  readonly columnBias: number;
}

export interface NightSkyMeshData {
  readonly positions: Float32Array;
  /** RGBA, linear light, alpha 1. */
  readonly colors: Float32Array;
  readonly indices: Uint16Array;
  readonly vertexCount: number;
  /** The two vertices whose y is the top of the sky (the caller moves them with the streamed zones). */
  readonly topVertices: readonly [number, number];
}

type Rgb = readonly [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Drawn sky colour (sRGB channels in [0, 1]) at (x from the centre, y above the ground), the glow included. */
export function nightSkyColor(spec: NightSkySpec, x: number, y: number): Rgb {
  const { stops, glow } = spec;
  let base: Rgb = hexToSrgb(stops[stops.length - 1].color);
  for (let i = 0; i < stops.length - 1; i++) {
    if (y >= stops[i + 1].y) continue;
    const t = clamp01((y - stops[i].y) / (stops[i + 1].y - stops[i].y));
    base = mix(hexToSrgb(stops[i].color), hexToSrgb(stops[i + 1].color), t);
    break;
  }
  const d = Math.hypot(x / glow.radiusX, (y - glow.y) / glow.radiusY);
  return mix(base, hexToSrgb(glow.color), glow.strength * clamp01(1 - d) ** glow.exponent);
}

/** Height of a hill's crest above the ground at x. */
export function hillCrestHeight(hill: NightHill, x: number): number {
  return (
    hill.base +
    (hill.amplitude * (1 + Math.sin(x * hill.frequency + hill.phase))) / 2 +
    hill.ripple * Math.sin(x * hill.rippleFrequency + 2 * hill.phase)
  );
}

/** The backdrop mesh: the glow band, the sky above it (its top row at the last upper row until the caller moves it), then the hills. */
export function buildNightSkyMesh(spec: NightSkySpec, m: NightSkyMeshSpec): NightSkyMeshData {
  if (!Number.isInteger(m.skyColumns) || m.skyColumns < 1) throw new RangeError(`skyColumns must be an integer >= 1: ${m.skyColumns}`);
  if (!Number.isInteger(m.hillColumns) || m.hillColumns < 1) throw new RangeError(`hillColumns must be an integer >= 1: ${m.hillColumns}`);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const vertex = (x: number, y: number, z: number, c: Rgb): number => {
    positions.push(x, y, z);
    colors.push(srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]), 1);
    return positions.length / 3 - 1;
  };
  /** Rows bottom to top, `columns` + 1 vertices each, counter-clockwise toward +z. Returns the first vertex of the last row. */
  const grid = (rows: number, columns: number, at: (column: number, row: number) => number): number => {
    let last = 0;
    for (let r = 0; r < rows; r++) {
      const start = positions.length / 3;
      for (let c = 0; c <= columns; c++) at(c, r);
      if (r > 0) {
        for (let c = 0; c < columns; c++) {
          const a = last + c;
          const b = start + c;
          indices.push(a, a + 1, b + 1, a, b + 1, b);
        }
      }
      last = start;
    }
    return last;
  };
  const xOf = (c: number, columns: number) => {
    const s = (2 * c) / columns - 1;
    return (m.left + m.right) / 2 + ((m.right - m.left) / 2) * Math.sign(s) * Math.abs(s) ** m.columnBias;
  };
  const sky = (x: number, y: number) => vertex(x, m.groundY + y, m.skyZ, nightSkyColor(spec, x - m.centerX, y));

  grid(m.glowRows.length, m.skyColumns, (c, r) => sky(xOf(c, m.skyColumns), m.glowRows[r]));
  const lastRow = m.upperRows.length - 1;
  const top = grid(m.upperRows.length + 1, 1, (c, r) => sky(xOf(c, 1), m.upperRows[Math.min(r, lastRow)]));
  for (const hill of spec.hills) {
    const crest = hexToSrgb(hill.crest);
    const foot = hexToSrgb(hill.foot);
    grid(2, m.hillColumns, (c, r) => {
      const x = xOf(c, m.hillColumns);
      const y = r === 0 ? 0 : hillCrestHeight(hill, x - m.centerX);
      return vertex(x, m.groundY + y, m.planeZ - hill.depthOffset, r === 0 ? foot : crest);
    });
  }
  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
    vertexCount: positions.length / 3,
    topVertices: [top, top + 1],
  };
}

/** A framed orthographic view, pitched down by elevationDeg, `target` at the screen centre. */
export interface NightSkyView {
  readonly elevationDeg: number;
  readonly target: readonly [number, number, number];
  /** The view-plane rectangle the framed zoom keeps visible (getFramedCameraZoom). */
  readonly frameViewSize: { readonly width: number; readonly height: number };
}

const viewUp = (elevationDeg: number, y: number, z: number): number => {
  const phi = (elevationDeg * Math.PI) / 180;
  return y * Math.cos(phi) - z * Math.sin(phi);
};

/** CSS values of a view for nightSkyVeil: its centre height (a number) and one world unit on a full-screen view (a length). */
export function nightSkyViewCss(view: NightSkyView): { readonly centre: string; readonly unit: string } {
  const { width, height } = view.frameViewSize;
  return {
    centre: viewUp(view.elevationDeg, view.target[1], view.target[2]).toFixed(3),
    unit: `min(100dvw / ${width}, 100dvh / ${height})`,
  };
}

/** Where the element sits: CSS expressions, so one gradient follows every view and layout. */
export interface NightSkyVeilPlace {
  readonly elevationDeg: number;
  readonly groundY: number;
  readonly skyZ: number;
  readonly centre: string;
  readonly unit: string;
  readonly elementTop: string;
}

/**
 * The sky's middle column as a CSS gradient that lies exactly over the drawn sky, for an element whose top is `elementTop` on a
 * full-screen view. `heights` (above the ground) go from top to bottom.
 */
export function nightSkyVeil(spec: NightSkySpec, place: NightSkyVeilPlace, heights: readonly number[]): string {
  const stops = heights.map((y) => {
    const up = viewUp(place.elevationDeg, place.groundY + y, place.skyZ).toFixed(3);
    const rgb = nightSkyColor(spec, 0, y).map((c) => Math.round(c * SRGB_CHANNEL_MAX));
    return `rgb(${rgb.join(" ")}) calc(50dvh - (${up} - ${place.centre}) * ${place.unit} - ${place.elementTop})`;
  });
  return `linear-gradient(${stops.join(", ")})`;
}
