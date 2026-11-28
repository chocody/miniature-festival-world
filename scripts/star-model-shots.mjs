#!/usr/bin/env node
// New Year wish-star hero renders, LOD sheet and design picker thumbnails (MFW-139, backlog 17.14; docs/design/models.md §14).
//
//   node scripts/star-model-shots.mjs        (Node ≥ 22.15: registerHooks and type stripping)
//
// New Year cannot be opened in the app yet (the sky is 17.13, the picker 17.15), so this harness renders each star design with
// three in the Playwright Chromium already installed for e2e, like scripts/christmas-model-shots.mjs (same page, camera,
// lights, tone mapping and material; a fake origin served by page.route; no new dependency, no server). The glb design comes
// from public/models/new-year; the procedural designs are built in memory from src/core/customization/starMeshData.ts
// (loaded through a Node resolve hook) and served from /procedural/ (never written to disk). It writes
// docs/design/screenshots/mfw-139/<id>-hero-night.png (390 × 844, DPR 1), a LOD sheet (stars-lod-sheet-night.png, 800 × 800,
// rows = designs, columns = full / medium / low), crops the NIGHT heroes into public/ui/star-designs/<id>.png like
// scripts/krathong-thumbnails.mjs (New Year is night-only) and writes a thumbnail sheet (thumbnails-sheet.png). Honors
// PW_CHROMIUM_PATH. The real customize-view shots come in 17.15.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  fileUnder,
  ORIGIN,
  PAGE_HTML,
  SHOT_CAMERA,
  SHOT_LIGHTS,
  SHOT_MATERIAL,
  SHOT_TONE_MAPPING,
  SHOT_VIEWPORT,
  THUMBNAIL_CROP,
  THUMBNAIL_OUT_PX,
} from "./christmas-model-shots.mjs";
import { writeGlb } from "./krathong-models-lib.mjs";
import { writeThumbnails } from "./krathong-thumbnails.mjs";

/** = STAR_DESIGN_IDS (src/config/starDesigns.config.ts), in the same order; ST1 pins it. */
export const STAR_SHOT_DESIGN_IDS = Object.freeze(["star_classic_01", "star_sparkle_01", "star_comet_01"]);
/** = STAR_DESIGN_SOURCES[id].kind (src/config/starModels.config.ts); ST1 pins it. */
export const STAR_SHOT_SOURCE_KIND = Object.freeze({ star_classic_01: "glb", star_sparkle_01: "procedural", star_comet_01: "procedural" });
/** = STAR_LODS. */
const STAR_SHOT_LODS = Object.freeze(["full", "medium", "low"]);
export const STAR_SHOT_OUT_DIR = "docs/design/screenshots/mfw-139";
export const STAR_THUMBNAIL_OUT_DIR = "public/ui/star-designs";
export const STAR_LOD_SHEET_PATH = `${STAR_SHOT_OUT_DIR}/stars-lod-sheet-night.png`;
export const STAR_THUMBNAIL_SHEET_PATH = `${STAR_SHOT_OUT_DIR}/thumbnails-sheet.png`;

/** Hero NIGHT render of one design, relative to the repo root. */
export function starShotPath(id) {
  if (!STAR_SHOT_DESIGN_IDS.includes(id)) throw new Error(`unknown star shot design ${id}`);
  return `${STAR_SHOT_OUT_DIR}/${id}-hero-night.png`;
}

/** URL of one design at one LOD on the fake origin: the committed glb (= starDesignUrl) or the in-memory procedural build. */
export function starShotModelUrl(id, lod) {
  const kind = /** @type {Record<string, string>} */ (STAR_SHOT_SOURCE_KIND)[id];
  if (kind === undefined) throw new Error(`unknown star shot design ${id}`);
  return kind === "glb" ? `/models/new-year/${id}.${lod}.glb` : `/procedural/${id}.${lod}.glb`;
}

/** The LOD sheet: row r = design (top to bottom), column c = LOD (full, medium, low; left to right). */
export const STAR_LOD_SHEET = Object.freeze({
  viewport: Object.freeze({ width: 800, height: 800 }),
  camera: SHOT_CAMERA,
  items: Object.freeze(
    STAR_SHOT_DESIGN_IDS.flatMap((id, r) =>
      STAR_SHOT_LODS.map((lod, c) => Object.freeze({ id, lod, position: Object.freeze([(c - 1) * 2.5, (1 - r) * 2.5, 0]) })),
    ),
  ),
});

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_TYPES = { ".js": "text/javascript", ".glb": "model/gltf-binary" };
const PROCEDURAL_GENERATOR = "mfw scripts/star-model-shots.mjs";

/**
 * Resolves the TypeScript specifiers of src/ for the Node resolve hook: `@/x` → <ROOT>/src/x.ts; `./` or `../` from a `.ts`
 * parent → the path + `.ts` (or the path itself when it ends in `.ts`). Returns an absolute existing path, else null.
 * @param {string} specifier
 * @param {string | null} parentPath absolute path of the importing file
 * @returns {string | null}
 */
export function resolveSrcSpecifier(specifier, parentPath) {
  let path = null;
  if (specifier.startsWith("@/")) path = join(ROOT, "src", `${specifier.slice(2)}.ts`);
  else if ((specifier.startsWith("./") || specifier.startsWith("../")) && parentPath !== null && parentPath.endsWith(".ts")) {
    const base = resolve(dirname(parentPath), specifier);
    path = base.endsWith(".ts") ? base : `${base}.ts`;
  }
  return path !== null && isAbsolute(path) && existsSync(path) ? path : null;
}

async function main() {
  const { registerHooks } = await import("node:module");
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const parent = context.parentURL?.startsWith("file:") ? fileURLToPath(context.parentURL) : null;
      const path = resolveSrcSpecifier(specifier, parent);
      if (path === null) return nextResolve(specifier, context);
      return { url: pathToFileURL(path).href, shortCircuit: true };
    },
  });
  const { buildStarDesignMeshData } = await import(pathToFileURL(join(ROOT, "src/core/customization/starMeshData.ts")).href);
  /** @type {Map<string, Uint8Array>} */
  const procedural = new Map();
  for (const id of STAR_SHOT_DESIGN_IDS) {
    if (STAR_SHOT_SOURCE_KIND[/** @type {keyof typeof STAR_SHOT_SOURCE_KIND} */ (id)] !== "procedural") continue;
    for (const lod of STAR_SHOT_LODS) {
      procedural.set(starShotModelUrl(id, lod), writeGlb(buildStarDesignMeshData(id, lod), { generator: PROCEDURAL_GENERATOR, extras: null }));
    }
  }

  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const context = await browser.newContext({ viewport: SHOT_VIEWPORT, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const threeDir = join(ROOT, "node_modules/three");
    const modelDir = join(ROOT, "public/models/new-year");
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.fulfill({ status: 404, body: "" });
      if (url.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML });
      if (url.pathname.startsWith("/procedural/")) {
        const bytes = procedural.get(url.pathname);
        if (bytes === undefined) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ status: 200, contentType: CONTENT_TYPES[".glb"], body: Buffer.from(bytes) });
      }
      let file = null;
      if (url.pathname.startsWith("/three/")) file = fileUnder(threeDir, url.pathname.slice("/three/".length));
      else if (url.pathname.startsWith("/models/new-year/")) file = fileUnder(modelDir, url.pathname.slice("/models/new-year/".length));
      if (file === null) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ status: 200, contentType: CONTENT_TYPES[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
    });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.__harnessReady === true);
    mkdirSync(join(ROOT, STAR_SHOT_OUT_DIR), { recursive: true });
    for (const id of STAR_SHOT_DESIGN_IDS) {
      await page.evaluate((config) => window.__render(config), {
        models: [{ url: starShotModelUrl(id, "full"), position: [0, 0, 0] }],
        viewport: SHOT_VIEWPORT,
        camera: SHOT_CAMERA,
        lights: SHOT_LIGHTS.NIGHT,
        toneMapping: SHOT_TONE_MAPPING,
        material: SHOT_MATERIAL,
      });
      await page.waitForFunction(() => window.__shotReady === true);
      await page.screenshot({ type: "png", path: join(ROOT, starShotPath(id)) });
      process.stdout.write(`${starShotPath(id)}\n`);
    }
    const sheetPage = await context.newPage();
    await sheetPage.setViewportSize(STAR_LOD_SHEET.viewport);
    await sheetPage.goto(`${ORIGIN}/`);
    await sheetPage.waitForFunction(() => window.__harnessReady === true);
    await sheetPage.evaluate((config) => window.__render(config), {
      models: STAR_LOD_SHEET.items.map((item) => ({ url: starShotModelUrl(item.id, item.lod), position: item.position })),
      viewport: STAR_LOD_SHEET.viewport,
      camera: STAR_LOD_SHEET.camera,
      lights: SHOT_LIGHTS.NIGHT,
      toneMapping: SHOT_TONE_MAPPING,
      material: SHOT_MATERIAL,
    });
    await sheetPage.waitForFunction(() => window.__shotReady === true);
    await sheetPage.screenshot({ type: "png", path: join(ROOT, STAR_LOD_SHEET_PATH) });
    process.stdout.write(`${STAR_LOD_SHEET_PATH}\n`);
    await sheetPage.close();
    const thumbPage = await browser.newPage({ viewport: { width: THUMBNAIL_OUT_PX, height: THUMBNAIL_OUT_PX }, deviceScaleFactor: 1 });
    await writeThumbnails(thumbPage, {
      ids: STAR_SHOT_DESIGN_IDS,
      sourcePath: starShotPath,
      sourceWidthPx: SHOT_VIEWPORT.width,
      crop: THUMBNAIL_CROP,
      outPx: THUMBNAIL_OUT_PX,
      outDir: STAR_THUMBNAIL_OUT_DIR,
    });
    await thumbPage.close();
    const ids = STAR_SHOT_DESIGN_IDS;
    const sheet = await browser.newPage({ viewport: { width: ids.length * THUMBNAIL_OUT_PX, height: THUMBNAIL_OUT_PX }, deviceScaleFactor: 1 });
    const images = ids
      .map((id) => readFileSync(join(ROOT, STAR_THUMBNAIL_OUT_DIR, `${id}.png`)).toString("base64"))
      .map((data) => `<img src="data:image/png;base64,${data}" style="display:block;width:${THUMBNAIL_OUT_PX}px;height:${THUMBNAIL_OUT_PX}px;margin:0">`)
      .join("");
    await sheet.setContent(`<html><body style="margin:0"><div style="display:flex">${images}</div></body></html>`);
    await sheet.locator("img").evaluateAll((imgs) =>
      Promise.all(imgs.map((img) => (img.complete ? undefined : new Promise((r) => img.addEventListener("load", r))))),
    );
    await sheet.screenshot({ type: "png", path: join(ROOT, STAR_THUMBNAIL_SHEET_PATH) });
    process.stdout.write(`${STAR_THUMBNAIL_SHEET_PATH}\n`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
}
