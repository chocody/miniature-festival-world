import { readFileSync } from "node:fs";
import path from "node:path";
import type { StarDesignId } from "@/config/starDesigns.config";
import type { StarLod } from "@/config/starModels.config";
import type { DesignMeshData } from "@/core/customization/designGlb";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";

/*
 * Test-only (MFW-138): the committed star GLBs read with fs instead of fetch (the pattern of ornamentGlbLoader.ts). Shared by the
 * star batch, component and budget tests so they draw the real classic star geometry. The star GLBs parse with the ornament parser
 * (hook = null), as starDesignLoader does.
 */
const ROOT = path.resolve(__dirname, "../../..");

export function starGlbPath(design: StarDesignId, lod: StarLod): string {
  return path.join(ROOT, "public/models/new-year", `${design}.${lod}.glb`);
}

/** Parses one committed GLB from a fresh ArrayBuffer copy (the parser returns views on it). */
export function readStarGlb(design: StarDesignId, lod: StarLod): DesignMeshData {
  const bytes = readFileSync(starGlbPath(design, lod));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return parseOrnamentDesignGlb(buffer);
}

/** A StarDesignLoad over the committed files. */
export function loadStarGlbFromDisk(design: StarDesignId, lod: StarLod): Promise<DesignMeshData> {
  return new Promise((resolve, reject) => {
    try {
      resolve(readStarGlb(design, lod));
    } catch (error) {
      reject(error);
    }
  });
}
