import { InstancedMesh } from "three";
import { SKY_STAR_WORLD_SCALE, STAR_BATCH_CAPACITY, type StarTwinkleSpec } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import type { StarLod } from "@/config/starModels.config";
import { skyCoordToWorld, type ConstellationSkyConfig } from "@/core/world/constellationSky";
import { twinkleScale, writeSkyStarMatrix, type SkyStarPlan } from "@/core/world/skyStars";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import { STAR_DESIGN_USERDATA_KEY } from "@/components/models/newYear/StarModel";

/*
 * MFW-138 (wish stars in the sky): three InstancedMeshes, one per star design, shared by every streamed star zone. Created once per
 * asset set with STAR_BATCH_CAPACITY instances each; a zone entering or leaving the window only rewrites the instance buffers (no GPU
 * allocation per zone or tier change). Each pose is derived from the stored coord and the zone count and lives only in the instance
 * buffer (invariants A, B). The twinkle rewrites only the scale diagonal of each matrix. No React.
 */

export const NEW_YEAR_STARS_GROUP_NAME = "new-year-stars";
export const newYearStarBatchName = (d: StarDesignId): string => `new-year-stars-${d}`;
/** userData key of the group: the star zones, joined by ",". */
export const STAR_ZONES_USERDATA_KEY = "starZones";
/** userData key: "body" (the design geometry drawn) or "fallback" (the tinted sphere while the classic glb loads). */
export const STAR_SOURCE_USERDATA_KEY = "starSource";
export const STAR_LOD_USERDATA_KEY = "starLod";
/** userData key of each batch: its `creationIds` array (the same object, rewritten in place). */
export const STAR_IDS_USERDATA_KEY = "starIds";

export type StarBatchSource = "body" | "fallback";

export interface NewYearStarBatches {
  readonly meshes: Readonly<Record<StarDesignId, InstancedMesh>>;
  /** [i] = creation id of instance i; arrays are reused, length = the mesh count. */
  readonly creationIds: Readonly<Record<StarDesignId, string[]>>;
  /** [i] = twinkle phase of instance i (length STAR_BATCH_CAPACITY). */
  readonly phases: Readonly<Record<StarDesignId, Float32Array>>;
  /** [i] = rest scale of instance i: SKY_STAR_WORLD_SCALE × the star's own size (length STAR_BATCH_CAPACITY). */
  readonly restScales: Readonly<Record<StarDesignId, Float32Array>>;
  /** Disposes the three InstancedMeshes, once per call (no latch); never the assets' geometry or material. */
  dispose(): void;
}

export interface NewYearStarsInput {
  readonly sky: ConstellationSkyConfig;
  readonly zoneCount: number;
  readonly plan: SkyStarPlan;
  readonly lod: StarLod;
}

const MATRIX_FLOATS = 16;

export function createNewYearStarBatches(assets: StarAssets): NewYearStarBatches {
  const meshes = {} as Record<StarDesignId, InstancedMesh>;
  const creationIds = {} as Record<StarDesignId, string[]>;
  const phases = {} as Record<StarDesignId, Float32Array>;
  const restScales = {} as Record<StarDesignId, Float32Array>;
  for (const d of STAR_DESIGN_IDS) {
    const mesh = new InstancedMesh(assets.fallbackGeometry, assets.fallbackMaterial(d), STAR_BATCH_CAPACITY);
    mesh.count = 0;
    // No star shadows on any tier (DRAFT, MFW-138 Q4).
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = newYearStarBatchName(d);
    mesh.userData[STAR_DESIGN_USERDATA_KEY] = d;
    mesh.userData[STAR_SOURCE_USERDATA_KEY] = "fallback" satisfies StarBatchSource;
    meshes[d] = mesh;
    creationIds[d] = [];
    mesh.userData[STAR_IDS_USERDATA_KEY] = creationIds[d];
    phases[d] = new Float32Array(STAR_BATCH_CAPACITY);
    restScales[d] = new Float32Array(STAR_BATCH_CAPACITY);
  }
  return {
    meshes: Object.freeze(meshes),
    creationIds: Object.freeze(creationIds),
    phases: Object.freeze(phases),
    restScales: Object.freeze(restScales),
    dispose() {
      for (const d of STAR_DESIGN_IDS) meshes[d].dispose();
    },
  };
}

/**
 * Rewrites every design batch from the plan: the design geometry at `lod` with the shared vertex-colour material, or the fallback
 * sphere with its tint; one instance matrix per star (at skyCoordToWorld, rest scale SKY_STAR_WORLD_SCALE × its size). Called when items, N,
 * zones, tier or a load change; never per frame. More stars of one design than the batch capacity → RangeError.
 */
export function applyNewYearStars(b: NewYearStarBatches, assets: StarAssets, input: NewYearStarsInput): void {
  const { sky, zoneCount, plan, lod } = input;
  for (const d of STAR_DESIGN_IDS) {
    const count = plan.byDesign[d].length;
    if (count > STAR_BATCH_CAPACITY) {
      throw new RangeError(`${count} ${d} stars exceed the batch capacity ${STAR_BATCH_CAPACITY}`);
    }
  }
  for (const d of STAR_DESIGN_IDS) {
    const mesh = b.meshes[d];
    const placements = plan.byDesign[d];
    const geometry = assets.geometry(d, lod);
    if (geometry) {
      mesh.geometry = geometry;
      mesh.material = assets.designMaterial;
    } else {
      mesh.geometry = assets.fallbackGeometry;
      mesh.material = assets.fallbackMaterial(d);
    }
    mesh.userData[STAR_SOURCE_USERDATA_KEY] = (geometry ? "body" : "fallback") satisfies StarBatchSource;
    mesh.userData[STAR_LOD_USERDATA_KEY] = lod;
    const array = mesh.instanceMatrix.array as Float32Array;
    const ids = b.creationIds[d];
    const phases = b.phases[d];
    const restScales = b.restScales[d];
    ids.length = placements.length;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const w = skyCoordToWorld(sky, p.coord, p.zoneId, zoneCount);
      restScales[i] = SKY_STAR_WORLD_SCALE * p.size;
      writeSkyStarMatrix(array, i * MATRIX_FLOATS, w.x, w.y, w.z, restScales[i]);
      ids[i] = p.id;
      phases[i] = p.twinklePhase;
    }
    mesh.count = placements.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

/**
 * Per frame, allocation-free: sets the scale diagonal of every drawn star to its rest scale × twinkleScale(now, phase) and flags
 * the non-empty instance buffers for upload. Never touches the translation.
 */
export function writeNewYearStarTwinkle(b: NewYearStarBatches, nowMs: number, spec: StarTwinkleSpec): void {
  for (let k = 0; k < STAR_DESIGN_IDS.length; k++) {
    const d = STAR_DESIGN_IDS[k];
    const mesh = b.meshes[d];
    const count = mesh.count;
    if (count === 0) continue;
    const array = mesh.instanceMatrix.array as Float32Array;
    const phases = b.phases[d];
    const restScales = b.restScales[d];
    for (let i = 0; i < count; i++) {
      const s = restScales[i] * twinkleScale(nowMs, phases[i], spec);
      const o = i * MATRIX_FLOATS;
      array[o] = s;
      array[o + 5] = s;
      array[o + 10] = s;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Star draw calls of a plan: one per design with ≥ 1 star (≤ three). */
export function newYearStarDrawCalls(plan: SkyStarPlan): number {
  return STAR_DESIGN_IDS.filter((d) => plan.byDesign[d].length > 0).length;
}
