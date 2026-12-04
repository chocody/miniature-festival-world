// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* MFW-112: the ornament pick handler and the bubble anchor frame allocate nothing, log nothing and create no GPU resource. */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const ANCHOR = "src/components/canvas3d/christmas/OrnamentBubbleAnchor.tsx";
const PICK = "src/components/canvas3d/christmas/ornamentInspect.ts";
const NEW_FILES = [
  ANCHOR,
  PICK,
  "src/components/canvas3d/christmas/ornamentBubbleProjection.ts",
  "src/components/ui/ChristmasOrnamentInspect.tsx",
];
const ALLOCATION = /\bnew\b|\.map\(|\.filter\(|\.slice\(|Array\.from|\.\.\./;
const CONSOLE = /\bconsole\./;
const NEW_RESOURCE = /new\s+\w*(Geometry|Material|Texture)\b|TextureLoader|useTexture|CanvasTexture|DataTexture/;

/** From `useFrame((state) => {` to the matching `\n  });\n` (2-space indent). */
function frameBody(source: string): string {
  const start = source.indexOf("useFrame((state) => {");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf("\n  });\n", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end + 6);
}

/** The returned click handler: from `return function onOrnamentClick(` to the closing `\n  };\n`. */
function handlerBody(source: string): string {
  const start = source.indexOf("return function onOrnamentClick(");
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

describe("christmas ornament inspect audit (MFW-112)", () => {
  it("positive controls", () => {
    expect(ALLOCATION.test("n" + "ew Vector3()")).toBe(true);
    expect(ALLOCATION.test("a.m" + "ap(f)")).toBe(true);
    expect(ALLOCATION.test("{ ." + "..x }")).toBe(true);
    expect(CONSOLE.test("con" + "sole.log(1)")).toBe(true);
    expect(NEW_RESOURCE.test("n" + "ew SphereGeometry(1)")).toBe(true);
  });

  it("AU1 the anchor frame, the click handler and the per-click helpers allocate nothing", () => {
    const anchor = read(ANCHOR);
    const pick = read(PICK);
    for (const body of [
      frameBody(anchor),
      handlerBody(pick),
      functionSource(pick, "resolveOrnamentTap"),
      functionSource(pick, "locateOrnamentInstance"),
      functionSource(pick, "writeOrnamentPoint"),
      functionSource(read("src/components/canvas3d/christmas/ornamentBubbleProjection.ts"), "projectOrnamentAnchor"),
    ]) {
      expect(body).not.toMatch(ALLOCATION);
    }
  });

  it("AU2 no console in the new files", () => {
    for (const f of NEW_FILES) expect({ f, console: CONSOLE.test(read(f)) }).toEqual({ f, console: false });
  });

  it("AU3 no geometry, material or texture is created by the new files", () => {
    for (const f of NEW_FILES) expect({ f, resource: NEW_RESOURCE.test(read(f)) }).toEqual({ f, resource: false });
  });
});
