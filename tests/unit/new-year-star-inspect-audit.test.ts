// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* MFW-145: the star pick, the bubble anchor tick and the per-click helpers allocate nothing, log nothing and create no GPU resource outside the plane assets. */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const PICK_CORE = "src/core/world/skyStarInspect.ts";
const HELPERS = "src/components/canvas3d/newYear/starInspect.ts";
const SCENE = "src/components/canvas3d/newYear/NewYearStarInspect.tsx";
const HOOK = "src/components/ui/useStarInspectProps.ts";
const NEW_FILES = [PICK_CORE, HELPERS, SCENE, HOOK];
const ALLOCATION = /\bnew\b|\.map\(|\.filter\(|\.slice\(|Array\.from|\.\.\./;
const CONSOLE = /\bconsole\./;
const NEW_RESOURCE = /new\s+\w*(Geometry|Material|Texture)\b|TextureLoader|useTexture|CanvasTexture|DataTexture/;

/** The returned click handler: from `return function onStarTap(` to the closing `\n  };\n`. */
function handlerBody(source: string): string {
  const start = source.indexOf("return function onStarTap(");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf("\n  };\n", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end + 5);
}

/** From `export function <name>(` to the first line that is exactly `}`. */
function functionSource(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  return source.slice(start, source.indexOf("\n}\n", start) + 2);
}

describe("new year star inspect audit (MFW-145)", () => {
  it("positive controls", () => {
    expect(ALLOCATION.test("n" + "ew Vector3()")).toBe(true);
    expect(ALLOCATION.test("a.m" + "ap(f)")).toBe(true);
    expect(ALLOCATION.test("{ ." + "..x }")).toBe(true);
    expect(CONSOLE.test("con" + "sole.log(1)")).toBe(true);
    expect(NEW_RESOURCE.test("n" + "ew PlaneGeometry(1)")).toBe(true);
  });

  it("AU1 the pick, the instance lookup, the bubble write and the click handler allocate nothing", () => {
    const helpers = read(HELPERS);
    for (const body of [
      functionSource(read(PICK_CORE), "resolveSkyStarTap"),
      functionSource(helpers, "locateStarInstance"),
      functionSource(helpers, "writeStarBubble"),
      handlerBody(helpers),
    ]) {
      expect(body).not.toMatch(ALLOCATION);
    }
  });

  it("AU2 no console in the new source files", () => {
    for (const f of NEW_FILES) expect({ f, console: CONSOLE.test(read(f)) }).toEqual({ f, console: false });
  });

  it("AU3 a geometry or material is created only inside createStarTapPlaneAssets", () => {
    const helpers = read(HELPERS);
    const assets = functionSource(helpers, "createStarTapPlaneAssets");
    expect(assets).toMatch(NEW_RESOURCE);
    expect(helpers.replace(assets, "")).not.toMatch(NEW_RESOURCE);
    for (const f of [PICK_CORE, SCENE, HOOK]) expect({ f, resource: NEW_RESOURCE.test(read(f)) }).toEqual({ f, resource: false });
  });
});
