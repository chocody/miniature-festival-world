import { MeshLambertMaterial, MeshStandardMaterial, type BufferGeometry, type Material } from "three";
import { CHRISTMAS_VILLAGE_TIERS } from "@/config/events/christmas.village.config";
import {
  CHRISTMAS_PROP_IDS,
  CHRISTMAS_PROP_LODS,
  christmasPropUrl,
  type ChristmasPropId,
  type ChristmasPropLod,
} from "@/config/christmasPropModels.config";
import { ORNAMENT_DESIGN_BODY_MATERIAL } from "@/config/ornamentModels.config";
import { TIER_BUDGETS, type RenderTier } from "@/config/performance.config";
import { parseOrnamentDesignGlb, type OrnamentDesignMeshData } from "@/core/customization/ornamentDesignGlb";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { createDesignGlbLoader } from "../designGlbLoader";
import { CHRISTMAS_PROP_TRANSFORMS } from "./christmasVillageLayout";
import { buildDesignGeometry } from "../designGeometry";

/*
 * MFW-105 (winter village): the owner's snowman and gift pile (MFW-124 GLBs) — one geometry per loaded (prop, LOD) and the two
 * vertex-colour body programs of the ornaments (standard on HIGH / MEDIUM, Lambert on LOW: no new program), per canvas.
 */

export type ChristmasPropLoad = (prop: ChristmasPropId, lod: ChristmasPropLod) => Promise<OrnamentDesignMeshData>;

/** Its own instance of the shared design GLB loader: one fetch per URL per session, no retry, never logs. */
const loader = createDesignGlbLoader(parseOrnamentDesignGlb, "christmas prop model");

export const loadChristmasProp: ChristmasPropLoad = (prop, lod) => loader.load(christmasPropUrl(prop, lod));

export interface ChristmasPropAssets {
  /** Starts loading a prop file. Idempotent; a no-op after dispose. */
  request(prop: ChristmasPropId, lod: ChristmasPropLod): void;
  /** The loaded geometry (same object every call), or null while loading / after a failed load. */
  geometry(prop: ChristmasPropId, lod: ChristmasPropLod): BufferGeometry | null;
  /** +1 for every prop geometry that becomes available. */
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  /** The ornament design-body material (ORNAMENT_DESIGN_BODY_MATERIAL), HIGH / MEDIUM. */
  readonly standardMaterial: MeshStandardMaterial;
  /** The LOW ornament body program: Lambert with vertex colours. */
  readonly lambertMaterial: MeshLambertMaterial;
  listGeometries(): readonly BufferGeometry[];
  listMaterials(): readonly Material[];
  /** Disposes every geometry and both materials once; idempotent. */
  dispose(): void;
}

const key = (prop: ChristmasPropId, lod: ChristmasPropLod) => `${prop}@${lod}`;

export function createChristmasPropAssets(options: { readonly loadProp?: ChristmasPropLoad } = {}): ChristmasPropAssets {
  const loadProp = options.loadProp ?? loadChristmasProp;
  const { color, roughness, metalness, vertexColors } = ORNAMENT_DESIGN_BODY_MATERIAL;
  const standardMaterial = new MeshStandardMaterial({ color, roughness, metalness, vertexColors });
  const lambertMaterial = new MeshLambertMaterial({ color, vertexColors });
  const requested = new Set<string>();
  const geometries = new Map<string, BufferGeometry>();
  const listeners = new Set<() => void>();
  let version = 0;
  let disposed = false;
  return {
    request(prop, lod) {
      const k = key(prop, lod);
      if (disposed || requested.has(k)) return;
      requested.add(k);
      loadProp(prop, lod).then(
        (data) => {
          if (disposed) return;
          geometries.set(k, buildDesignGeometry(data));
          version += 1;
          for (const listener of [...listeners]) listener();
        },
        () => {}, // the loader records the failure; the prop is simply not drawn
      );
    },
    geometry: (prop, lod) => geometries.get(key(prop, lod)) ?? null,
    getVersion: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    standardMaterial,
    lambertMaterial,
    listGeometries: () => [...geometries.values()],
    listMaterials: () => [standardMaterial, lambertMaterial],
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const g of geometries.values()) g.dispose();
      geometries.clear();
      standardMaterial.dispose();
      lambertMaterial.dispose();
      listeners.clear();
    },
  };
}

export interface ChristmasPropDraw {
  readonly prop: ChristmasPropId;
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly transforms: readonly InstanceTransform[];
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

/**
 * One draw per loaded prop, in CHRISTMAS_PROP_IDS order: the tier's LOD, else the other LOD if it is already loaded (no gap while
 * the tier's file loads), else nothing. Material by the tier's vertexColorMaterial; shadows only where the tier has them.
 */
export function christmasPropDraws(assets: ChristmasPropAssets, tier: RenderTier, shadows: boolean): readonly ChristmasPropDraw[] {
  const { propLod, vertexColorMaterial } = CHRISTMAS_VILLAGE_TIERS[tier];
  const material = vertexColorMaterial === "lambert" ? assets.lambertMaterial : assets.standardMaterial;
  const shadow = shadows && TIER_BUDGETS[tier].shadows;
  const draws: ChristmasPropDraw[] = [];
  for (const prop of CHRISTMAS_PROP_IDS) {
    let geometry = assets.geometry(prop, propLod);
    for (const lod of CHRISTMAS_PROP_LODS) {
      if (geometry !== null) break;
      if (lod !== propLod) geometry = assets.geometry(prop, lod);
    }
    if (geometry === null) continue;
    draws.push({ prop, geometry, material, transforms: CHRISTMAS_PROP_TRANSFORMS[prop], castShadow: shadow, receiveShadow: shadow });
  }
  return draws;
}
