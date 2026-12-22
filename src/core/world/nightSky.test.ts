// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hexToSrgb } from "@/core/math/relativeLuminance";
import { buildNightSkyMesh, hillCrestHeight, nightSkyColor, nightSkyVeil, nightSkyViewCss, type NightSkyMeshSpec, type NightSkySpec } from "./nightSky";

const SPEC: NightSkySpec = {
  stops: [
    { y: 0, color: "#804020" },
    { y: 2, color: "#402010" },
    { y: 6, color: "#000010" },
  ],
  glow: { color: "#FF8040", y: 0, strength: 0.5, radiusX: 4, radiusY: 1, exponent: 1 },
  hills: [
    { depthOffset: 1.2, base: 0.5, amplitude: 0.2, ripple: 0.05, frequency: 0.5, rippleFrequency: 1, phase: 1, crest: "#303060", foot: "#202040" },
    { depthOffset: 1.1, base: 0.1, amplitude: 0.2, ripple: 0.05, frequency: 0.5, rippleFrequency: 1, phase: 2, crest: "#202040", foot: "#101030" },
  ],
};
const MESH: NightSkyMeshSpec = {
  left: -10,
  right: 12,
  centerX: 1,
  groundY: 0.5,
  skyZ: -5,
  planeZ: -4,
  glowRows: [0, 1],
  upperRows: [1, 2, 6],
  skyColumns: 4,
  hillColumns: 6,
  columnBias: 1.5,
};
const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

describe("night sky (MFW-172)", () => {
  it("NK1 the colour follows the stops, keeps the last one above them, and the glow fades out from its centre", () => {
    close(nightSkyColor(SPEC, 100, 0), hexToSrgb("#804020"));
    close(nightSkyColor(SPEC, 100, 2), hexToSrgb("#402010"));
    close(nightSkyColor(SPEC, 0, 50), hexToSrgb("#000010"));
    const red = (x: number, y: number) => nightSkyColor(SPEC, x, y)[0];
    expect(red(0, 0)).toBeCloseTo((0x80 + 0xff) / 2 / 255, 6);
    expect(red(0, 0)).toBeGreaterThan(red(2, 0));
    expect(red(2, 0)).toBeGreaterThan(red(4, 0));
    expect(red(-2, 0)).toBe(red(2, 0));
    expect(red(4, 0)).toBeCloseTo(0x80 / 255, 6);
  });

  it("NK2 one mesh: triangles, upward-facing winding, full width, the hills in front of the sky with their feet on the ground", () => {
    const d = buildNightSkyMesh(SPEC, MESH);
    expect(d.indices.length / 3).toBe(2 * (4 * 1 + 1 * 3 + 2 * 6));
    expect(d.vertexCount).toBe(d.positions.length / 3);
    expect(d.colors).toHaveLength(d.vertexCount * 4);
    const at = (v: number) => [...d.positions.slice(v * 3, v * 3 + 3)];
    for (let t = 0; t < d.indices.length; t += 3) {
      const [a, b, c] = [at(d.indices[t]), at(d.indices[t + 1]), at(d.indices[t + 2])];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      expect(area).toBeGreaterThanOrEqual(0); // faces +z (the sky's last row has no height until the caller moves it)
    }
    const all = Array.from({ length: d.vertexCount }, (_, v) => at(v));
    expect(Math.min(...all.map((p) => p[0]))).toBe(-10);
    expect(Math.max(...all.map((p) => p[0]))).toBe(12);
    expect(Math.min(...all.map((p) => p[1]))).toBe(0.5);
    for (const v of d.topVertices) expect(at(v)[1]).toBe(6.5);
    for (const hill of SPEC.hills) {
      const z = Math.fround(-4 - hill.depthOffset);
      const row = all.filter((p) => p[2] === z);
      expect(row).toHaveLength(2 * 7);
      expect(row.slice(0, 7).every((p) => p[1] === 0.5)).toBe(true);
      for (const p of row.slice(7)) expect(p[1]).toBeCloseTo(0.5 + hillCrestHeight(hill, p[0] - 1), 5);
    }
  });

  it("NK3 bad column counts throw RangeError", () => {
    for (const bad of [0, 1.5]) {
      expect(() => buildNightSkyMesh(SPEC, { ...MESH, skyColumns: bad })).toThrow(RangeError);
      expect(() => buildNightSkyMesh(SPEC, { ...MESH, hillColumns: bad })).toThrow(RangeError);
    }
  });

  it("NK4 the veil lists the sky's middle colours at their screen heights", () => {
    const view = nightSkyViewCss({ elevationDeg: 0, target: [0, 3, 0], frameViewSize: { width: 5, height: 8 } });
    expect(view).toEqual({ centre: "3.000", unit: "min(100dvw / 5, 100dvh / 8)" });
    const css = nightSkyVeil(SPEC, { elevationDeg: 0, groundY: 0, skyZ: -5, centre: "3", unit: "10px", elementTop: "1rem" }, [6, 2]);
    expect(css).toBe(
      "linear-gradient(rgb(0 0 16) calc(50dvh - (6.000 - 3) * 10px - 1rem), rgb(64 32 16) calc(50dvh - (2.000 - 3) * 10px - 1rem))",
    );
  });
});
