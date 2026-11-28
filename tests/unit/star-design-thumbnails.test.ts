// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import {
  STAR_DESIGN_SOURCES,
  STAR_DESIGN_THUMBNAIL_MAX_BYTES,
  STAR_DESIGN_THUMBNAIL_PUBLIC_PATH,
  STAR_DESIGN_THUMBNAIL_PX,
  STAR_LODS,
  starDesignThumbnailUrl,
  starDesignUrl,
} from "@/config/starModels.config";
import { SHOT_CAMERA, THUMBNAIL_OUT_PX } from "../../scripts/christmas-model-shots.mjs";
import {
  resolveSrcSpecifier,
  STAR_LOD_SHEET,
  STAR_LOD_SHEET_PATH,
  STAR_SHOT_DESIGN_IDS,
  STAR_SHOT_SOURCE_KIND,
  STAR_THUMBNAIL_OUT_DIR,
  STAR_THUMBNAIL_SHEET_PATH,
  starShotModelUrl,
  starShotPath,
} from "../../scripts/star-model-shots.mjs";

const ROOT = process.cwd();
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR_WIDTH_OFFSET = 16;
const IHDR_HEIGHT_OFFSET = 20;

function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  expect([...bytes.subarray(0, PNG_SIGNATURE.length)], path).toEqual(PNG_SIGNATURE);
  return { width: bytes.readUInt32BE(IHDR_WIDTH_OFFSET), height: bytes.readUInt32BE(IHDR_HEIGHT_OFFSET) };
}

/** MFW-139: the committed star picker thumbnails, hero renders and sheets (scripts/star-model-shots.mjs). */
describe("star design thumbnails and renders (MFW-139)", () => {
  it("ST1: the script's literals match the app config", () => {
    expect([...STAR_SHOT_DESIGN_IDS]).toEqual([...STAR_DESIGN_IDS]);
    for (const id of STAR_DESIGN_IDS) expect(STAR_SHOT_SOURCE_KIND[id], id).toBe(STAR_DESIGN_SOURCES[id].kind);
    expect(THUMBNAIL_OUT_PX).toBe(STAR_DESIGN_THUMBNAIL_PX);
    expect("/" + STAR_THUMBNAIL_OUT_DIR.replace(/^public\//, "")).toBe(STAR_DESIGN_THUMBNAIL_PUBLIC_PATH);
    expect(starShotModelUrl("star_classic_01", "full")).toBe(starDesignUrl("star_classic_01", "full"));
    expect(starShotModelUrl("star_comet_01", "low")).toBe("/procedural/star_comet_01.low.glb");
    expect(() => starShotModelUrl("nope", "full")).toThrow(/unknown star shot design nope/);
  });

  it.each(STAR_DESIGN_IDS)("ST2: %s is a square PNG of the thumbnail size within the byte guard", (id) => {
    const path = join("public", starDesignThumbnailUrl(id));
    expect(existsSync(path)).toBe(true);
    expect(pngSize(path)).toEqual({ width: STAR_DESIGN_THUMBNAIL_PX, height: STAR_DESIGN_THUMBNAIL_PX });
    expect(statSync(path).size).toBeLessThanOrEqual(STAR_DESIGN_THUMBNAIL_MAX_BYTES);
  });

  it("ST3: the thumbnail directory holds exactly the three design PNGs", () => {
    expect(readdirSync(join("public", STAR_DESIGN_THUMBNAIL_PUBLIC_PATH)).sort()).toEqual(STAR_DESIGN_IDS.map((id) => `${id}.png`).sort());
  });

  it("ST4: hero renders, the LOD sheet and the thumbnail sheet exist at their sizes", () => {
    for (const id of STAR_DESIGN_IDS) expect(existsSync(starShotPath(id)), starShotPath(id)).toBe(true);
    expect(pngSize(STAR_LOD_SHEET_PATH)).toEqual({ width: 800, height: 800 });
    expect(pngSize(STAR_THUMBNAIL_SHEET_PATH)).toEqual({ width: 336, height: 112 });
    expect(() => starShotPath("x")).toThrow(/unknown star shot design x/);
  });

  it("ST5: the LOD sheet covers every design × LOD once with the hero camera", () => {
    const keys = STAR_LOD_SHEET.items.map((item) => `${item.id}.${item.lod}`).sort();
    expect(keys).toEqual(STAR_DESIGN_IDS.flatMap((id) => STAR_LODS.map((lod) => `${id}.${lod}`)).sort());
    expect(STAR_LOD_SHEET.camera).toEqual(SHOT_CAMERA);
    expect(STAR_LOD_SHEET.viewport).toEqual({ width: 800, height: 800 });
  });

  it("ST6: resolveSrcSpecifier maps the src TypeScript specifiers only", () => {
    expect(resolveSrcSpecifier("@/config/starModels.config", null)).toMatch(/src\/config\/starModels\.config\.ts$/);
    const parent = join(ROOT, "src/core/customization/starMeshData.ts");
    expect(resolveSrcSpecifier("./designGlb", parent)).toMatch(/src\/core\/customization\/designGlb\.ts$/);
    expect(resolveSrcSpecifier("three", parent)).toBeNull();
    expect(resolveSrcSpecifier("node:fs", parent)).toBeNull();
    expect(resolveSrcSpecifier("@/nope/missing", null)).toBeNull();
  });
});
