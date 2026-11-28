import type { RenderTier } from "@/config/performance.config";
import { ORNAMENT_MODEL_RADIUS, type OrnamentLod } from "@/config/ornamentModels.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import type { OrnamentHookAnchor } from "@/core/customization/ornamentDesignGlb";

/*
 * Ornaments on the tree (MFW-104, backlog 16.18): one InstancedMesh per design across the ornament bands. Three-free.
 * The guards these numbers are compared against (HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES, ZONE_ITEM_CAP) are only read here.
 */

/**
 * Most bands that hang ornaments at once, per tier. DRAFT (open-questions row 64): 5 on HIGH / MEDIUM, 1 on LOW (fix round,
 * owner 2026-11-28: CI's SwiftShader drew the 3-band LOW tree at ~10 FPS). ornamentBands uses r = floor((max − 1) / 2), so only
 * odd values matter (2 behaves like 1). The tree itself still mounts and streams its full window; only the nearest bands of that
 * window hang ornaments.
 */
export const TREE_RENDERED_BAND_MAX: Readonly<Record<RenderTier, number>> = Object.freeze({ HIGH: 5, MEDIUM: 5, LOW: 1 });

/** Lit material of the loaded ornament design bodies: the shared standard (PBR) material, or a cheaper per-batch Lambert one. */
export const ORNAMENT_BODY_MATERIALS = Object.freeze(["standard", "lambert"] as const);
export type OrnamentBodyMaterial = (typeof ORNAMENT_BODY_MATERIALS)[number];

/**
 * Tree ornaments per tier: the LOD (DRAFT, open-questions row 64 / plan L16 v3: medium on HIGH / MEDIUM, low on LOW) and the
 * design-body material (DRAFT, fix round, owner 2026-11-28: Lambert with vertex colours on LOW only; HIGH / MEDIUM keep the
 * shared standard material).
 */
export const ORNAMENT_TIERS: Readonly<Record<RenderTier, Readonly<{ lod: OrnamentLod; bodyMaterial: OrnamentBodyMaterial }>>> =
  Object.freeze({
    HIGH: Object.freeze({ lod: "medium", bodyMaterial: "standard" }),
    MEDIUM: Object.freeze({ lod: "medium", bodyMaterial: "standard" }),
    LOW: Object.freeze({ lod: "low", bodyMaterial: "lambert" }),
  });

/** Instances of each design batch: one design may fill every slot of every ornament band (400). */
export const ORNAMENT_BATCH_CAPACITY = Math.max(...Object.values(TREE_RENDERED_BAND_MAX)) * ZONE_ITEM_CAP;

/** Lead guard on the mounted ornament triangles on LOW (plan L16 "The owner's models": LOW 240 × 100). */
export const TREE_ORNAMENT_LOW_MAX_TRIANGLES = 24_000;

/** Model-local hook used when the drawn geometry has none (the fallback sphere, or a GLB without `ornamentHook`): its top. */
export const ORNAMENT_DEFAULT_HOOK: OrnamentHookAnchor = Object.freeze({ x: 0, y: ORNAMENT_MODEL_RADIUS, z: 0 });
