#!/usr/bin/env node
// Colours the New Year wish-star models (MFW-139, backlog 17.14; docs/design/models.md §14).
//
//   node scripts/new-year-models.mjs [--design <id>] [--check]
//
// Reads assets/christmas/decimated/<sourceId>.<lod>.glb (the owner's star_01 sources, reused in place) and writes
// public/models/new-year/<id>.<lod>.glb for every design of scripts/new-year-models.designs.mjs (or only <id>) and every LOD:
// 3 files (star_classic_01 × three LODs), through the unchanged 16.15 pipeline (buildOrnamentLod) with its own generator.
// --check writes nothing and exits 1 when any committed output differs from a fresh build.
// Exit: 0 ok · 1 differs (--check) · 2 usage error / missing source.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildOrnamentLod } from "./christmas-models-lib.mjs";
import { runModelPackCli } from "./model-pack-cli.mjs";
import { NEW_YEAR_MODEL_DESIGNS } from "./new-year-models.designs.mjs";

export const NEW_YEAR_GLB_GENERATOR = "mfw scripts/new-year-models.mjs";
export const LODS = /** @type {const} */ (["full", "medium", "low"]);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE_DIR = join(ROOT, "assets/christmas/decimated");
export const PUBLIC_DIR = join(ROOT, "public/models/new-year");

/**
 * buildOrnamentLod with the New Year generator.
 * @param {Uint8Array} bytes decimated source GLB
 * @param {import("./christmas-models.designs.mjs").OrnamentDesignSpec} design
 * @param {"full" | "medium" | "low"} lod
 * @returns {Uint8Array}
 */
export function buildNewYearModelLod(bytes, design, lod) {
  return buildOrnamentLod(bytes, design, lod, { generator: NEW_YEAR_GLB_GENERATOR });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runModelPackCli({
    name: "new year models",
    script: "scripts/new-year-models.mjs",
    designs: NEW_YEAR_MODEL_DESIGNS,
    lods: LODS,
    sourceDir: SOURCE_DIR,
    publicDir: PUBLIC_DIR,
    build: buildNewYearModelLod,
  });
}
