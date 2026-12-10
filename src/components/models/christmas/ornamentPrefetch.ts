"use client";

import { useEffect } from "react";
import { ORNAMENT_TIERS } from "@/config/events/christmas.ornaments.config";
import { ORNAMENT_DEFAULT_DESIGN, ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ORNAMENT_HERO_LOD, ornamentDesignSource, type OrnamentLod } from "@/config/ornamentModels.config";
import type { RenderTier } from "@/config/performance.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { loadOrnamentDesign, type OrnamentDesignLoad } from "./ornamentDesignLoader";

/**
 * The model files the Christmas scene asks for first on a tier (MFW-161): the default design at the hero LOD (the customize hero)
 * and every design at the tier's tree LOD. Designs without a glb source are skipped.
 */
export function ornamentPrefetchList(tier: RenderTier): readonly (readonly [OrnamentDesignId, OrnamentLod])[] {
  const treeLod = ORNAMENT_TIERS[tier].lod;
  const list: (readonly [OrnamentDesignId, OrnamentLod])[] = [[ORNAMENT_DEFAULT_DESIGN, ORNAMENT_HERO_LOD]];
  for (const d of ORNAMENT_DESIGN_IDS) list.push([d, treeLod]);
  return list.filter(([d]) => ornamentDesignSource(d)?.kind === "glb");
}

/**
 * Starts those downloads through the session loader (one fetch per URL), so the canvas finds them cached or in flight instead of
 * starting them after its lazy chunk mounts. Failures are left to the loader's status (the scene then shows the fallback sphere).
 */
export function prefetchOrnamentModels(tier: RenderTier, load: OrnamentDesignLoad = loadOrnamentDesign): void {
  for (const [design, lod] of ornamentPrefetchList(tier)) load(design, lod).catch(() => {});
}

/** Prefetches once the device profiler has decided the tier (and again for a new tier), while `enabled`. */
export function useOrnamentModelPrefetch(enabled: boolean): void {
  const profiled = useDeviceStore((s) => s.profiled);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  useEffect(() => {
    if (enabled && profiled) prefetchOrnamentModels(qualityTier);
  }, [enabled, profiled, qualityTier]);
}
