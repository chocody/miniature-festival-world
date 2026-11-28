import type { RenderTier } from "@/config/performance.config";
import { TIER_ANTIALIAS, TIER_BUDGETS } from "@/config/performance.config";
import { MOON_SHADOW_MAP_SIZE_PX } from "@/config/scene.config";

/** Shared per-tier render settings of every 3D viewport (river and Christmas tree; moved out of index.tsx in MFW-100). */
export interface SceneRenderSettings {
  dpr: [number, number];
  shadows: boolean;
  maxTextureSize: number;
  antialias: boolean;
  shadowMapSizePx: number;
}

export function getSceneRenderSettings(tier: RenderTier): SceneRenderSettings {
  const budget = TIER_BUDGETS[tier];
  return {
    dpr: [1, budget.pixelRatioCap],
    shadows: budget.shadows,
    maxTextureSize: budget.maxTextureSize,
    antialias: TIER_ANTIALIAS[tier],
    shadowMapSizePx: Math.min(MOON_SHADOW_MAP_SIZE_PX, budget.maxTextureSize),
  };
}
