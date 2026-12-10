// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { LineSegments, MeshStandardMaterial, type BufferAttribute } from "three";
import { NEW_YEAR_CONSTELLATION_LINE_MATERIAL } from "@/config/events/newYear.constellations.config";
import { NEW_YEAR_PLINTH_MATERIAL } from "@/config/events/newYear.look.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { skyCoordToWorld } from "@/core/world/constellationSky";
import { skyConstellationEdges, type SkyConstellationEdge } from "@/core/world/skyConstellations";
import type { PublicCreation } from "@/services/api/creationTypes";
import { createMatteMaterial } from "../geometry";
import {
  applyConstellationZoneLines,
  CONSTELLATION_SEGMENTS_USERDATA_KEY,
  createConstellationZoneLines,
  newYearConstellationLinesName,
} from "./newYearConstellationLines";

const T0 = Date.parse("2026-12-28T00:00:00.000Z");
function star(id: string, u: number, v: number, atMs: number): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: 1,
    appearance: { design: "star_classic_01" },
    coord: { mode: "PLANAR_ZONE", u, v },
    publicWishText: null,
    createdAt: new Date(atMs).toISOString(),
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const SC2 = [star("A", 0.1, 0.1, T0), star("B", 0.9, 0.1, T0 + 1000), star("C", 0.8, 0.2, T0 + 2000)];
const pos = (l: { mesh: LineSegments }) => l.mesh.geometry.getAttribute("position") as BufferAttribute;
const material = () => new MeshStandardMaterial();

describe("newYearConstellationLines", () => {
  it("NCL1: create gives an empty hidden fixed-capacity mesh", () => {
    const lines = createConstellationZoneLines(4, material());
    expect(lines.mesh).toBeInstanceOf(LineSegments);
    expect(lines.mesh.name).toBe("new-year-constellation-4");
    expect(newYearConstellationLinesName(4)).toBe(lines.mesh.name);
    const normal = lines.mesh.geometry.getAttribute("normal");
    expect(pos(lines).count).toBe(158);
    expect(normal.count).toBe(158);
    for (let i = 0; i < normal.count; i++) expect([normal.getX(i), normal.getY(i), normal.getZ(i)]).toEqual([0, 0, 1]);
    expect(lines.mesh.geometry.drawRange.count).toBe(0);
    expect(lines.mesh.visible).toBe(false);
    expect(lines.mesh.userData[CONSTELLATION_SEGMENTS_USERDATA_KEY]).toBe(0);
    expect(lines.mesh.castShadow).toBe(false);
    expect(lines.mesh.receiveShadow).toBe(false);
  });

  it("NCL2: apply writes derived vertices and re-applying reuses the geometry", () => {
    const lines = createConstellationZoneLines(1, material());
    const edges = skyConstellationEdges(NEW_YEAR_SKY, 1, SC2);
    expect(edges.map((e) => [e.from.id, e.to.id])).toEqual([
      ["B", "A"],
      ["C", "B"],
    ]);
    applyConstellationZoneLines(lines, NEW_YEAR_SKY, 6, edges);
    expect(lines.mesh.geometry.drawRange.count).toBe(4);
    const expected = [edges[0].from, edges[0].to, edges[1].from, edges[1].to].map((s) => skyCoordToWorld(NEW_YEAR_SKY, s.coord, 1, 6));
    const p = pos(lines);
    expected.forEach((w, i) => {
      expect(p.getX(i)).toBeCloseTo(w.x, 5);
      expect(p.getY(i)).toBeCloseTo(w.y, 5);
      expect(p.getZ(i)).toBeCloseTo(w.z, 5);
    });
    expect([p.getX(157), p.getY(157), p.getZ(157)]).toEqual([p.getX(0), p.getY(0), p.getZ(0)]);
    expect(lines.mesh.visible).toBe(true);
    expect(lines.mesh.userData[CONSTELLATION_SEGMENTS_USERDATA_KEY]).toBe(2);
    const sphere = lines.mesh.geometry.boundingSphere!;
    for (const w of expected) {
      expect(Math.hypot(w.x - sphere.center.x, w.y - sphere.center.y, w.z - sphere.center.z)).toBeLessThanOrEqual(sphere.radius + 1e-4);
    }
    const geometry = lines.mesh.geometry;
    applyConstellationZoneLines(lines, NEW_YEAR_SKY, 6, []);
    expect(lines.mesh.geometry).toBe(geometry);
    expect(geometry.drawRange.count).toBe(0);
    expect(lines.mesh.visible).toBe(false);
  });

  it("NCL3: more edges than the capacity throw before writing", () => {
    const lines = createConstellationZoneLines(1, material());
    applyConstellationZoneLines(lines, NEW_YEAR_SKY, 6, skyConstellationEdges(NEW_YEAR_SKY, 1, SC2));
    const edge = skyConstellationEdges(NEW_YEAR_SKY, 1, SC2)[0] as SkyConstellationEdge;
    expect(() => applyConstellationZoneLines(lines, NEW_YEAR_SKY, 6, Array.from({ length: 80 }, () => edge))).toThrow(RangeError);
    expect(lines.mesh.geometry.drawRange.count).toBe(4);
  });

  it("NCL4: dispose disposes the geometry once and never the material", () => {
    const m = material();
    const lines = createConstellationZoneLines(1, m);
    const g = vi.spyOn(lines.mesh.geometry, "dispose");
    const md = vi.spyOn(m, "dispose");
    lines.dispose();
    expect(g).toHaveBeenCalledTimes(1);
    expect(md).not.toHaveBeenCalled();
  });

  it("NCL5: the line material and geometry keep the plinth's shader program", () => {
    const line = createMatteMaterial(NEW_YEAR_CONSTELLATION_LINE_MATERIAL);
    const plinth = createMatteMaterial(NEW_YEAR_PLINTH_MATERIAL);
    for (const m of [line, plinth]) expect(m).toBeInstanceOf(MeshStandardMaterial);
    for (const k of ["transparent", "vertexColors", "flatShading", "map", "fog", "toneMapped", "blending"] as const) {
      expect(line[k]).toBe(plinth[k]);
    }
    expect(line.transparent).toBe(false);
    const lines = createConstellationZoneLines(1, line);
    expect(lines.mesh.geometry.getAttribute("normal")).toBeDefined();
    expect(lines.mesh.geometry.getAttribute("color")).toBeUndefined();
    line.dispose();
    plinth.dispose();
    lines.dispose();
  });
});
