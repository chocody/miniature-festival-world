import { readFileSync } from "node:fs";
import path from "node:path";
import type { OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { OrnamentLod } from "@/config/ornamentModels.config";
import { parseOrnamentDesignGlb, type OrnamentDesignMeshData } from "@/core/customization/ornamentDesignGlb";

/*
 * Test-only (MFW-104): the committed ornament GLBs read with fs instead of fetch. Shared by the batch, component and budget
 * tests so they draw the real owner-made geometry and hooks.
 */
const ROOT = path.resolve(__dirname, "../../..");

export function ornamentGlbPath(design: OrnamentDesignId, lod: OrnamentLod): string {
  return path.join(ROOT, "public/models/christmas", `${design}.${lod}.glb`);
}

/** Parses one committed GLB from a fresh ArrayBuffer copy (the parser returns views on it). */
export function readOrnamentGlb(design: OrnamentDesignId, lod: OrnamentLod): OrnamentDesignMeshData {
  const bytes = readFileSync(ornamentGlbPath(design, lod));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return parseOrnamentDesignGlb(buffer);
}

/** An OrnamentDesignLoad over the committed files. */
export function loadOrnamentGlbFromDisk(design: OrnamentDesignId, lod: OrnamentLod): Promise<OrnamentDesignMeshData> {
  return new Promise((resolve, reject) => {
    try {
      resolve(readOrnamentGlb(design, lod));
    } catch (error) {
      reject(error);
    }
  });
}
