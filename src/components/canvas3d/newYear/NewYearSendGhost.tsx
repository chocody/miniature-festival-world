"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useState, type JSX } from "react";
import { Mesh, type BufferGeometry } from "three";
import { StarAssetsProvider, useStarAssets, useStarGeometry } from "@/components/models/newYear/StarAssetsProvider";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { NEW_YEAR_SEND_GHOST_NAME, SEND_GHOST_USERDATA_KEY } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS, SKY_STAR_WORLD_SCALE } from "@/config/events/newYear.stars.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import { skyCoordToWorld } from "@/core/world/constellationSky";
import { skyGhostKey, type SkyGhost } from "@/core/world/skySend";
import { useDeviceStore } from "@/store/useDeviceStore";
import { STAR_SOURCE_USERDATA_KEY, type StarBatchSource } from "./newYearStarBatches";

/*
 * MFW-141 (story 17-16): the send ghost — the visitor's star drawn at the slot it will take (RITUAL_RELEASE only; the viewport mounts
 * it there). One plain Mesh with the batch material types (the design body material, or the tinted fallback sphere while the classic
 * loads): no new shader program. Its pose is derived from the parametric ghost and the zone count (invariant B). Static (DRAFT look:
 * a solid star, the Christmas precedent): no frame hook, tick or spring, so the reduced-motion branch is the camera cut (D7). Its own
 * StarAssetsProvider disposes the geometry and materials on unmount.
 */

export interface NewYearSendGhostProps {
  readonly design: StarDesignId;
  readonly ghost: SkyGhost | null;
  /** Zones the sky draws (the viewport's view.zoneCount). */
  readonly zoneCount: number;
  /** Test seam, forwarded to the provider. */
  readonly loadDesign?: StarDesignLoad;
  /** Test seam; default: one Mesh per mount. */
  readonly mesh?: Mesh;
}

/** Writes the ghost mesh: geometry / material (body or fallback), visibility, the derived pose and the userData hooks. */
function applySendGhost(
  mesh: Mesh,
  assets: StarAssets,
  geometry: BufferGeometry | null,
  design: StarDesignId,
  ghost: SkyGhost | null,
  zoneCount: number,
): void {
  const body = geometry !== null;
  mesh.geometry = geometry ?? assets.fallbackGeometry;
  mesh.material = body ? assets.designMaterial : assets.fallbackMaterial(design);
  mesh.userData[STAR_SOURCE_USERDATA_KEY] = (body ? "body" : "fallback") satisfies StarBatchSource;
  mesh.name = NEW_YEAR_SEND_GHOST_NAME;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const shown = ghost !== null && ghost.zone <= zoneCount ? ghost : null;
  mesh.visible = shown !== null;
  if (shown !== null) {
    const p = skyCoordToWorld(NEW_YEAR_SKY, shown.slot, shown.zone, zoneCount);
    mesh.position.set(p.x, p.y, p.z);
    mesh.scale.setScalar(SKY_STAR_WORLD_SCALE);
    mesh.rotation.set(0, 0, 0);
  }
  mesh.userData[SEND_GHOST_USERDATA_KEY] = shown !== null ? skyGhostKey(shown) : "";
}

function SendGhostView({ design, ghost, zoneCount, mesh: meshProp }: Omit<NewYearSendGhostProps, "loadDesign">): JSX.Element {
  const assets = useStarAssets();
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const { lod } = NEW_YEAR_STAR_TIERS[qualityTier];
  const geometry = useStarGeometry(design, lod);
  const [ownMesh] = useState(() => new Mesh());
  const mesh = meshProp ?? ownMesh;
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    applySendGhost(mesh, assets, geometry, design, ghost, zoneCount);
    invalidate();
  }, [mesh, assets, geometry, design, ghost, zoneCount, invalidate]);

  return <primitive object={mesh} name={NEW_YEAR_SEND_GHOST_NAME} />;
}

/** The send ghost star (RITUAL_RELEASE). */
export function NewYearSendGhost({ loadDesign, ...rest }: NewYearSendGhostProps): JSX.Element {
  return (
    <StarAssetsProvider loadDesign={loadDesign}>
      <SendGhostView {...rest} />
    </StarAssetsProvider>
  );
}
