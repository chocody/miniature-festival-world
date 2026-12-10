import { InstancedMesh, MeshLambertMaterial } from "three";
import {
  ORNAMENT_BATCH_CAPACITY,
  ORNAMENT_DEFAULT_HOOK,
  type OrnamentBodyMaterial,
} from "@/config/events/christmas.ornaments.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ORNAMENT_DESIGN_BODY_MATERIAL, ORNAMENT_WORLD_SCALE, type OrnamentLod } from "@/config/ornamentModels.config";
import type { OrnamentHookAnchor } from "@/core/customization/ornamentDesignGlb";
import { treeTierGeometry, type GrowingTreeConfig } from "@/core/world/growingTree";
import {
  findOrnamentInstance,
  treeTierBaseYs,
  writeTreeOrnamentMatrix,
  type OrnamentInstancePlan,
  type TreeOrnamentPlacement,
} from "@/core/world/treeOrnaments";
import type { OrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import { ORNAMENT_DESIGN_USERDATA_KEY } from "@/components/models/christmas/OrnamentModel";

/*
 * MFW-104 (ornaments on the tree): six InstancedMeshes, one per ornament design, shared by every ornament band. Created once per mount
 * with ORNAMENT_BATCH_CAPACITY instances each; a band entering or leaving the window only rewrites the instance buffers (no GPU
 * allocation per band or tier change). The pose lives only in the instance buffer (invariant A). No React.
 */

export const CHRISTMAS_ORNAMENTS_GROUP_NAME = "christmas-ornaments";
export const christmasOrnamentBatchName = (d: OrnamentDesignId): string => `christmas-ornaments-${d}`;
/** userData key: "glb" (the owner-made model drawn) or "fallback" (the tinted sphere). */
export const ORNAMENT_SOURCE_USERDATA_KEY = "ornamentSource";
export const ORNAMENT_LOD_USERDATA_KEY = "ornamentLod";
/** userData key of the group: the ornament bands, joined by ",". */
export const ORNAMENT_BANDS_USERDATA_KEY = "ornamentBands";
/** MFW-112 userData key of each batch: its `creationIds` array (the same object, rewritten in place) for the e2e probe. */
export const ORNAMENT_IDS_USERDATA_KEY = "ornamentIds";

export type OrnamentBatchSource = "glb" | "fallback";

export interface ChristmasOrnamentBatches {
  readonly meshes: Readonly<Record<OrnamentDesignId, InstancedMesh>>;
  /** [i] = creation id of instance i; arrays are reused, length = the mesh count. */
  readonly creationIds: Readonly<Record<OrnamentDesignId, string[]>>;
  /** The cheaper vertex-colour body material of the tiers whose bodyMaterial is "lambert" (one per batch set). */
  readonly lambertBodyMaterial: MeshLambertMaterial;
  /** Disposes the six InstancedMeshes and the Lambert body material, once per call (no latch); never the assets' geometry or material. */
  dispose(): void;
}

const MATRIX_FLOATS = 16;

export function createChristmasOrnamentBatches(assets: OrnamentAssets): ChristmasOrnamentBatches {
  const meshes = {} as Record<OrnamentDesignId, InstancedMesh>;
  const creationIds = {} as Record<OrnamentDesignId, string[]>;
  for (const d of ORNAMENT_DESIGN_IDS) {
    const mesh = new InstancedMesh(assets.fallbackGeometry, assets.fallbackMaterial(d), ORNAMENT_BATCH_CAPACITY);
    mesh.count = 0;
    // No ornament shadows on any tier (DRAFT, open-questions row 64).
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = christmasOrnamentBatchName(d);
    mesh.userData[ORNAMENT_DESIGN_USERDATA_KEY] = d;
    mesh.userData[ORNAMENT_SOURCE_USERDATA_KEY] = "fallback" satisfies OrnamentBatchSource;
    meshes[d] = mesh;
    creationIds[d] = [];
    mesh.userData[ORNAMENT_IDS_USERDATA_KEY] = creationIds[d];
  }
  const { color, vertexColors } = ORNAMENT_DESIGN_BODY_MATERIAL;
  const lambertBodyMaterial = new MeshLambertMaterial({ color, vertexColors });
  return {
    meshes: Object.freeze(meshes),
    creationIds: Object.freeze(creationIds),
    lambertBodyMaterial,
    dispose() {
      for (const d of ORNAMENT_DESIGN_IDS) meshes[d].dispose();
      lambertBodyMaterial.dispose();
    },
  };
}

export interface ChristmasOrnamentsInput {
  readonly tree: GrowingTreeConfig;
  readonly bandCount: number;
  readonly plan: OrnamentInstancePlan;
  readonly lod: OrnamentLod;
  /** Material of the loaded design bodies (ORNAMENT_TIERS[tier].bodyMaterial); the fallback spheres keep their tint material. */
  readonly bodyMaterial: OrnamentBodyMaterial;
}

/**
 * Rewrites every design batch from the plan: the loaded design at `lod` (vertex-colour body material of the tier) or the fallback sphere,
 * one instance matrix per placement (hook on the slot, +Z along the normal, locked world scale). Called when items, N, bands,
 * tier or a load change; never per frame. More instances of one design than the batch capacity → RangeError.
 */
export function applyChristmasOrnaments(b: ChristmasOrnamentBatches, assets: OrnamentAssets, input: ChristmasOrnamentsInput): void {
  const { tree, bandCount, plan, lod, bodyMaterial } = input;
  for (const d of ORNAMENT_DESIGN_IDS) {
    const count = plan.byDesign[d].length;
    if (count > ORNAMENT_BATCH_CAPACITY) {
      throw new RangeError(`${count} ${d} ornaments exceed the batch capacity ${ORNAMENT_BATCH_CAPACITY}`);
    }
  }
  const baseYs = treeTierBaseYs(tree, plan.bands, bandCount);
  for (const d of ORNAMENT_DESIGN_IDS) {
    const mesh = b.meshes[d];
    const placements = plan.byDesign[d];
    const asset = assets.design(d, lod);
    if (asset) {
      mesh.geometry = asset.geometry;
      mesh.material = bodyMaterial === "lambert" ? b.lambertBodyMaterial : assets.designMaterial;
    } else {
      mesh.geometry = assets.fallbackGeometry;
      mesh.material = assets.fallbackMaterial(d);
    }
    mesh.userData[ORNAMENT_SOURCE_USERDATA_KEY] = (asset ? "glb" : "fallback") satisfies OrnamentBatchSource;
    // MFW-161: nothing (not the fallback sphere) while the design's model is still loading.
    mesh.visible = asset !== null || !assets.designPending(d, lod);
    mesh.userData[ORNAMENT_LOD_USERDATA_KEY] = lod;
    const hook = asset?.hook ?? ORNAMENT_DEFAULT_HOOK;
    const array = mesh.instanceMatrix.array as Float32Array;
    const ids = b.creationIds[d];
    ids.length = placements.length;
    placements.forEach((p, i) => {
      const baseY = baseYs.get(p.tierId);
      if (baseY === undefined) throw new RangeError(`tier ${p.tierId} is not in the ornament bands`);
      writeTreeOrnamentMatrix(array, i * MATRIX_FLOATS, p, baseY, ORNAMENT_WORLD_SCALE, hook);
      ids[i] = p.id;
    });
    mesh.count = placements.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

/** Ornament draw calls of a plan: one per design with ≥ 1 instance (≤ six). */
export function christmasOrnamentDrawCalls(plan: OrnamentInstancePlan): number {
  return ORNAMENT_DESIGN_IDS.filter((d) => plan.byDesign[d].length > 0).length;
}

/** MFW-111: the instance of a marked creation in the batches and what its matrix needs (resolved off-frame). */
export interface OrnamentMarkTarget {
  readonly design: OrnamentDesignId;
  readonly index: number;
  readonly placement: TreeOrnamentPlacement;
  readonly tierBaseY: number;
  readonly hook: OrnamentHookAnchor;
}

/**
 * MFW-111: off-frame (on a mark change or after applyChristmasOrnaments). null when `id` is not in input.plan. tierBaseY and hook are
 * the ones applyChristmasOrnaments uses for that instance.
 */
export function resolveOrnamentMarkTarget(assets: OrnamentAssets, input: ChristmasOrnamentsInput, id: string): OrnamentMarkTarget | null {
  const ref = findOrnamentInstance(input.plan, id);
  if (ref === null) return null;
  return {
    design: ref.design,
    index: ref.index,
    placement: ref.placement,
    tierBaseY: treeTierGeometry(input.tree, ref.placement.tierId, input.bandCount).baseY,
    hook: assets.design(ref.design, input.lod)?.hook ?? ORNAMENT_DEFAULT_HOOK,
  };
}

/**
 * MFW-111: per frame, allocation-free: rewrites ONE instance matrix at ORNAMENT_WORLD_SCALE × factor (the hook stays on the slot) and
 * flags the instance buffer for upload. index ≥ mesh.count is a no-op.
 */
export function writeOrnamentInstanceScale(b: ChristmasOrnamentBatches, target: OrnamentMarkTarget, factor: number): void {
  const mesh = b.meshes[target.design];
  if (target.index < 0 || target.index >= mesh.count) return;
  writeTreeOrnamentMatrix(
    mesh.instanceMatrix.array as Float32Array,
    target.index * MATRIX_FLOATS,
    target.placement,
    target.tierBaseY,
    ORNAMENT_WORLD_SCALE * factor,
    target.hook,
  );
  mesh.instanceMatrix.needsUpdate = true;
}
