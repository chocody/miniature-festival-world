import { type BufferGeometry, MeshStandardMaterial, SphereGeometry } from "three";
import { KRATHONG_MATTE_SURFACE } from "@/config/krathongModel.config";
import { ORNAMENT_FALLBACK_SPHERE_SEGMENTS } from "@/config/ornamentModels.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { STAR_DESIGN_BODY_MATERIAL, STAR_MODEL_RADIUS, starDesignSource, type StarGlowSpec, type StarLod } from "@/config/starModels.config";
import { buildStarDesignMeshData } from "@/core/customization/starMeshData";
import { buildDesignGeometry } from "../designGeometry";
import { loadStarDesign, type StarDesignLoad } from "./starDesignLoader";

export interface StarAssets {
  /** Starts loading a glb design (after the tier is decided). Idempotent; a no-op after dispose or for a procedural design. */
  requestDesign(design: StarDesignId, lod: StarLod): void;
  /**
   * The geometry of a design at one LOD (same object every call). A procedural design is built on the first call and cached; a
   * glb design is null while loading or after a failed load. Null after dispose.
   */
  geometry(design: StarDesignId, lod: StarLod): BufferGeometry | null;
  /** +1 for every glb design that becomes available. */
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  /** The one vertex-colour material of every design body (STAR_DESIGN_BODY_MATERIAL). */
  readonly designMaterial: MeshStandardMaterial;
  /** The shared low-poly sphere shown while the classic loads or after a failed load. */
  readonly fallbackGeometry: BufferGeometry;
  /** Matte, tinted with the design's fallbackColor; one material per distinct colour. */
  fallbackMaterial(design: StarDesignId): MeshStandardMaterial;
  listGeometries(): readonly BufferGeometry[];
  listMaterials(): readonly MeshStandardMaterial[];
  /** Disposes every geometry and material once; idempotent. */
  dispose(): void;
}

export interface CreateStarAssetsOptions {
  /** Default: the session-cached fetch loader (starDesignLoader). Tests inject their own. */
  readonly loadDesign?: StarDesignLoad;
  /** Default: buildStarDesignMeshData. Tests inject a spy. */
  readonly buildProcedural?: typeof buildStarDesignMeshData;
  /** MFW-178: makes the small stars of the sky shine; the same shader program (uniforms only). Default: the matte clay look. */
  readonly glow?: StarGlowSpec;
}

const key = (design: string, lod: string) => `${design}@${lod}`;

/**
 * One geometry per (design, LOD) actually shown, one shared vertex-colour material, one fallback sphere and one fallback
 * material per distinct tint, per canvas (MFW-140). Procedural designs are built lazily once and cached (never per render or per
 * frame); everything is disposed with the assets.
 */
export function createStarAssets(options: CreateStarAssetsOptions = {}): StarAssets {
  const loadDesign = options.loadDesign ?? loadStarDesign;
  const buildProcedural = options.buildProcedural ?? buildStarDesignMeshData;
  const { color, roughness, metalness, vertexColors } = STAR_DESIGN_BODY_MATERIAL;
  const designMaterial = new MeshStandardMaterial({ color, roughness, metalness, vertexColors });
  const fallbackGeometry = new SphereGeometry(
    STAR_MODEL_RADIUS,
    ORNAMENT_FALLBACK_SPHERE_SEGMENTS.width,
    ORNAMENT_FALLBACK_SPHERE_SEGMENTS.height,
  );
  fallbackGeometry.computeBoundingSphere();
  const fallbackByColor = new Map<string, MeshStandardMaterial>();
  for (const id of STAR_DESIGN_IDS) {
    const tint = starDesignSource(id).fallbackColor;
    if (!fallbackByColor.has(tint)) fallbackByColor.set(tint, new MeshStandardMaterial({ ...KRATHONG_MATTE_SURFACE, color: tint }));
  }
  if (options.glow !== undefined) {
    const { brightness, emissive, emissiveIntensity } = options.glow;
    for (const m of [designMaterial, ...fallbackByColor.values()]) {
      m.color.multiplyScalar(brightness);
      m.emissive.set(emissive);
      m.emissiveIntensity = emissiveIntensity;
    }
  }
  const requested = new Set<string>();
  const geometries = new Map<string, BufferGeometry>();
  const listeners = new Set<() => void>();
  let version = 0;
  let disposed = false;
  return {
    requestDesign(design, lod) {
      const k = key(design, lod);
      if (disposed || requested.has(k) || starDesignSource(design).kind !== "glb") return;
      requested.add(k);
      loadDesign(design, lod).then(
        (data) => {
          if (disposed) return;
          geometries.set(k, buildDesignGeometry(data));
          version += 1;
          for (const listener of [...listeners]) listener();
        },
        () => {}, // the loader records the failure; the fallback sphere stays
      );
    },
    geometry(design, lod) {
      if (disposed) return null;
      const k = key(design, lod);
      const cached = geometries.get(k);
      if (cached !== undefined) return cached;
      if (starDesignSource(design).kind !== "procedural") return null;
      const built = buildDesignGeometry(buildProcedural(design, lod));
      geometries.set(k, built);
      return built;
    },
    getVersion: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    designMaterial,
    fallbackGeometry,
    fallbackMaterial(design) {
      const found = fallbackByColor.get(starDesignSource(design).fallbackColor);
      if (!found) throw new Error(`no fallback material for star design ${design}`);
      return found;
    },
    listGeometries: () => [fallbackGeometry, ...geometries.values()],
    listMaterials: () => [designMaterial, ...fallbackByColor.values()],
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const geometry of geometries.values()) geometry.dispose();
      geometries.clear();
      fallbackGeometry.dispose();
      designMaterial.dispose();
      for (const material of fallbackByColor.values()) material.dispose();
      listeners.clear();
    },
  };
}
