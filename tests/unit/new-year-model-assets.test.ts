// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STAR_DESIGN_SOURCES,
  STAR_GLB_DESIGN_IDS,
  STAR_LODS,
  STAR_MAX_TRIANGLES_BY_LOD,
  STAR_MODEL_ASSET_BUDGET,
  STAR_MODEL_RADIUS,
  type StarLod,
} from "@/config/starModels.config";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";
import { srgbHexToLinearBytes, writeGlb } from "../../scripts/krathong-models-lib.mjs";
import { runModelPackCli } from "../../scripts/model-pack-cli.mjs";
import { NEW_YEAR_MODEL_DESIGNS, STAR_CLASSIC_GOLD } from "../../scripts/new-year-models.designs.mjs";
import { buildNewYearModelLod, NEW_YEAR_GLB_GENERATOR } from "../../scripts/new-year-models.mjs";

const ROOT = process.cwd();
const PUBLIC_DIR = join(ROOT, "public/models/new-year");
const SOURCE_DIR = join(ROOT, "assets/christmas/decimated");
const CHRISTMAS_DIR = join(ROOT, "public/models/christmas");
const publicFile = (id: string, lod: StarLod) => join(PUBLIC_DIR, `${id}.${lod}.glb`);
const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const parseFile = (path: string) => parseOrnamentDesignGlb(bufferOf(path));
const parse = (id: string, lod: StarLod) => parseFile(publicFile(id, lod));
function jsonOf(path: string): Record<string, unknown> {
  const b = readFileSync(path);
  const length = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + length).toString("utf8")) as Record<string, unknown>;
}
const specOf = (id: string) => {
  const spec = NEW_YEAR_MODEL_DESIGNS.find((d) => d.id === id);
  if (!spec) throw new Error(`no design spec for ${id}`);
  return spec;
};
const PAIRS = STAR_GLB_DESIGN_IDS.flatMap((id) => STAR_LODS.map((lod) => [id, lod] as const));
const run = (script: string, ...args: string[]) => spawnSync(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, encoding: "utf8" });

function extentOf(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let maxRadius = 0;
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
    maxRadius = Math.max(maxRadius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));
  }
  return { min, max, size: max.map((v, k) => v - min[k]), maxRadius };
}

/** A closed octahedron (radius 1), as in tests/unit/christmas-models-script.test.ts. */
function octahedronSource(): Uint8Array {
  const positions = Float32Array.from([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1]);
  const indices = [0, 2, 4, 4, 2, 1, 1, 2, 5, 5, 2, 0, 4, 3, 0, 1, 3, 4, 5, 3, 1, 0, 3, 5];
  return writeGlb(
    { positions, normals: new Float32Array(positions.length), colors: new Uint8Array((positions.length / 3) * 4), indices },
    { extras: null },
  );
}

describe("committed New Year star model assets (MFW-139)", () => {
  it("NA1: the public files, the reused sources, no new asset dir; the design table matches the registry", () => {
    expect(readdirSync(PUBLIC_DIR).sort()).toEqual(STAR_LODS.map((lod) => `star_classic_01.${lod}.glb`).sort());
    for (const lod of STAR_LODS) expect(statSync(join(SOURCE_DIR, `star_01.${lod}.glb`)).isFile(), lod).toBe(true);
    expect(existsSync(join(ROOT, "assets/new-year"))).toBe(false);
    expect(NEW_YEAR_MODEL_DESIGNS.map((d) => d.id)).toEqual([...STAR_GLB_DESIGN_IDS]);
  });

  it("NA2: size budget", () => {
    let total = 0;
    for (const [id, lod] of PAIRS) {
      const size = statSync(publicFile(id, lod)).size;
      expect(size, `${id}.${lod}`).toBeLessThanOrEqual(STAR_MODEL_ASSET_BUDGET.maxFileBytes);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(STAR_MODEL_ASSET_BUDGET.maxPublicTotalBytes);
  });

  it.each(PAIRS)("NA3: %s.%s follows the contract without a hook", (id, lod) => {
    expect(parse(id, lod).hook).toBeNull();
    const json = jsonOf(publicFile(id, lod));
    for (const key of ["materials", "textures", "images", "samplers"]) expect(json, key).not.toHaveProperty(key);
    const meshes = json.meshes as ({ primitives: { attributes: Record<string, number> }[] } & Record<string, unknown>)[];
    expect(Object.keys(meshes[0].primitives[0].attributes).sort()).toEqual(["COLOR_0", "NORMAL", "POSITION"]);
    expect(meshes[0]).not.toHaveProperty("extras");
    expect((json.asset as { generator: string }).generator).toBe(NEW_YEAR_GLB_GENERATOR);
  });

  it("NA4: triangle guards per LOD; full > medium > low", () => {
    for (const id of STAR_GLB_DESIGN_IDS) {
      const triangles = STAR_LODS.map((lod) => parse(id, lod).indices.length / 3);
      STAR_LODS.forEach((lod, i) => expect(triangles[i], `${id}.${lod}`).toBeLessThanOrEqual(STAR_MAX_TRIANGLES_BY_LOD[lod]));
      expect(triangles[0], id).toBeGreaterThan(triangles[1]);
      expect(triangles[1], id).toBeGreaterThan(triangles[2]);
    }
  });

  it.each(PAIRS)("NA5: %s.%s has the model radius and is flat facing ±Z", (id, lod) => {
    const { maxRadius, size } = extentOf(parse(id, lod).positions);
    expect(maxRadius).toBeGreaterThanOrEqual(STAR_MODEL_RADIUS - 1e-3);
    expect(maxRadius).toBeLessThanOrEqual(STAR_MODEL_RADIUS + 1e-6);
    expect(size[2]).toBeLessThan(size[0]);
    expect(size[2]).toBeLessThan(size[1]);
  });

  it.each(PAIRS)("NA6: %s.%s is the fresh pipeline output of the reused star_01 source", (id, lod) => {
    const spec = specOf(id);
    const source = join(SOURCE_DIR, `${spec.sourceId ?? spec.id}.${lod}.glb`);
    const built = buildNewYearModelLod(new Uint8Array(readFileSync(source)), spec, lod);
    expect(Buffer.compare(Buffer.from(built), readFileSync(publicFile(id, lod)))).toBe(0);
  });

  it("NA7: every vertex is the gold; gold = fallback = last rule colour and differs from the Christmas star", () => {
    const want = [...srgbHexToLinearBytes(STAR_CLASSIC_GOLD), 255];
    for (const [id, lod] of PAIRS) {
      const { colors } = parse(id, lod);
      for (let i = 0; i < colors.length; i += 4) expect([...colors.subarray(i, i + 4)], `${id}.${lod} vertex ${i / 4}`).toEqual(want);
    }
    expect(STAR_CLASSIC_GOLD).toBe(STAR_DESIGN_SOURCES.star_classic_01.fallbackColor);
    expect(STAR_DESIGN_SOURCES.star_classic_01.fallbackColor).toBe(specOf("star_classic_01").rules.at(-1)?.color);
    expect(STAR_CLASSIC_GOLD.toUpperCase()).not.toBe("#D1B271");
  });

  it.each(STAR_LODS)("NA8: star_classic_01.%s has the owner star_01 geometry (only the colour differs)", (lod) => {
    const star = parse("star_classic_01", lod);
    const christmas = parseFile(join(CHRISTMAS_DIR, `star_01.${lod}.glb`));
    expect(star.positions).toEqual(christmas.positions);
    expect(star.normals).toEqual(christmas.normals);
    expect(star.indices).toEqual(christmas.indices);
  });

  it("NA9: the New Year and Christmas packs are up to date", () => {
    const newYear = run("scripts/new-year-models.mjs", "--check");
    expect(newYear.status, newYear.stdout + newYear.stderr).toBe(0);
    expect(newYear.stdout).toContain("new year models: up to date");
    const christmas = run("scripts/christmas-models.mjs", "--check");
    expect(christmas.status, christmas.stdout + christmas.stderr).toBe(0);
  });

  it("NA10: runModelPackCli reads <sourceId>.<lod>.glb and writes <id>.<lod>.glb", () => {
    const dir = mkdtempSync(join(tmpdir(), "mfw-ny-pack-"));
    try {
      const sourceDir = join(dir, "src");
      const publicDir = join(dir, "out");
      mkdirSync(sourceDir);
      writeFileSync(join(sourceDir, "octa.full.glb"), octahedronSource());
      const pack = { name: "t", script: "t.mjs", lods: ["full"], sourceDir, publicDir, build: (bytes: Uint8Array) => bytes, argv: [] };
      expect(runModelPackCli({ ...pack, designs: [{ id: "copy", sourceId: "octa", lods: ["full"] }] })).toBe(0);
      expect(readdirSync(publicDir)).toEqual(["copy.full.glb"]);
      expect(Buffer.compare(readFileSync(join(publicDir, "copy.full.glb")), Buffer.from(octahedronSource()))).toBe(0);
      expect(runModelPackCli({ ...pack, designs: [{ id: "copy", sourceId: "missing", lods: ["full"] }] })).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
