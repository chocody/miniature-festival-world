"use client";

import { starDesignUrl, type StarLod } from "@/config/starModels.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";
import type { DesignMeshData } from "@/core/customization/designGlb";
import { createDesignGlbLoader } from "../designGlbLoader";

/**
 * Lazy loader of the committed New Year star GLBs (MFW-140; only star_classic_01 is a glb, the others are procedural). Its own
 * instance of the shared design GLB loader: one fetch per URL per session, no retry, never logs. The star GLBs parse with the
 * ornament parser (hook = null), as the MFW-139 asset test does.
 */
export type StarDesignLoad = (design: StarDesignId, lod: StarLod) => Promise<DesignMeshData>;

const loader = createDesignGlbLoader(parseOrnamentDesignGlb, "star model");

export const loadStarDesign: StarDesignLoad = (design, lod) => {
  const url = starDesignUrl(design, lod);
  if (url === null) return Promise.reject(new Error(`star design ${design} is procedural: nothing to load`));
  return loader.load(url);
};

export function resetStarDesignLoaderForTests(): void {
  loader.reset();
}
