// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* MFW-129: the constellation sky model and its config stay three-free and deterministic (server and client share them). */
const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
// Same specifier regex as growing-tree-boundary.test.ts (copied, not imported).
const SPECIFIER = /\b(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
function specifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map((m) => m[1] ?? m[2]);
}

const MODEL = "src/core/world/constellationSky.ts";
const SKY_CONFIG = "src/config/events/newYear.sky.config.ts";
const PROJECTION_TEST = "src/core/world/constellationSky.projection.test.ts";
const MODEL_ALLOWED = ["@/config/world.config", "@/core/coordinates/PlanarGridCoord", "@/core/coordinates/types"];

describe("constellation sky import boundary (MFW-129)", () => {
  it("SB1 imports only from the allowlist", () => {
    const extra = [...new Set(specifiers(read(MODEL)))].filter((s) => !MODEL_ALLOWED.includes(s));
    expect(extra).toEqual([]);
    const skyConfig = read(SKY_CONFIG);
    expect([...new Set(specifiers(skyConfig))]).toEqual(["@/core/world/constellationSky"]);
    const importLines = skyConfig.split("\n").filter((l) => /^\s*import\b/.test(l));
    expect(importLines.length).toBeGreaterThan(0);
    for (const line of importLines) expect(line).toMatch(/^\s*import type\b/);
  });

  it("SB2 no three, no Vector3, no randomness or clock", () => {
    for (const file of [MODEL, SKY_CONFIG, PROJECTION_TEST]) {
      const source = read(file);
      expect({ file, three: specifiers(source).filter((s) => /^(three|@react-three\/)/.test(s)) }).toEqual({ file, three: [] });
      for (const banned of ["Vector3", "Math.random", "Date.now"]) {
        expect({ file, banned, hit: source.includes(banned) }).toEqual({ file, banned, hit: false });
      }
    }
  });
});
