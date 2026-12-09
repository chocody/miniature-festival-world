"use client";

import { useMemo } from "react";
import { Mesh, type BufferGeometry, type MeshStandardMaterial } from "three";
import { SCENE_OBJECT_NAMES } from "@/components/canvas3d/sceneObjectNames";
import type { StarDesignId } from "@/config/starDesigns.config";
import { STAR_HERO_LOD, type StarLod } from "@/config/starModels.config";
import { useStarAssets, useStarGeometry } from "./StarAssetsProvider";

/** userData key holding the design id of the star mesh (MFW-140). */
export const STAR_DESIGN_USERDATA_KEY = "starDesign";

/**
 * One plain Mesh (a single object, not repeated: the sky batches of story 17-13 own instancing). The geometry and material belong to the
 * star assets: never dispose them here.
 */
export function createStarMesh(geometry: BufferGeometry, material: MeshStandardMaterial, design: StarDesignId, name: string): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.userData[STAR_DESIGN_USERDATA_KEY] = design;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = name;
  return mesh;
}

export interface StarModelProps {
  readonly design: StarDesignId;
  /** Default STAR_HERO_LOD. */
  readonly lod?: StarLod;
}

/**
 * One wish star (MFW-140): the design body (procedural, or the classic glb once loaded) with the shared vertex-colour material, the
 * tinted fallback sphere while the classic loads or after a failure. Static: no frame callback, so reduced motion needs no branch.
 */
export function StarModel({ design, lod = STAR_HERO_LOD }: StarModelProps) {
  const assets = useStarAssets();
  const geometry = useStarGeometry(design, lod);
  const body = geometry !== null;
  const name = body ? SCENE_OBJECT_NAMES.starDesignBody : SCENE_OBJECT_NAMES.starFallback;
  const meshGeometry = geometry ?? assets.fallbackGeometry;
  const material = body ? assets.designMaterial : assets.fallbackMaterial(design);
  const mesh = useMemo(() => createStarMesh(meshGeometry, material, design, name), [meshGeometry, material, design, name]);
  return <primitive object={mesh} name={name} castShadow={false} receiveShadow={false} />;
}
