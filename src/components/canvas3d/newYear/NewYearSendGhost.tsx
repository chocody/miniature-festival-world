"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef, useState, type JSX, type RefObject } from "react";
import { Mesh, type BufferGeometry } from "three";
import { StarAssetsProvider, useStarAssets, useStarGeometry } from "@/components/models/newYear/StarAssetsProvider";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { NEW_YEAR_STAR_FLIGHT_ORIGIN_Y } from "@/config/events/newYear.flight.config";
import { NEW_YEAR_SEND_GHOST_NAME, SEND_GHOST_USERDATA_KEY } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS, SKY_STAR_GLOW, SKY_STAR_WORLD_SCALE } from "@/config/events/newYear.stars.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import type { WorldVec3 } from "@/core/coordinates/types";
import type { HangMotionFrame } from "@/core/effects/treeHangMotion";
import { skyCoordToWorld } from "@/core/world/constellationSky";
import { skyStarSize } from "@/core/world/skyStars";
import { skyGhostKey, writeSkyStarFlightPose, type SkyGhost, type SkyStarPose } from "@/core/world/skySend";
import { useDeviceStore } from "@/store/useDeviceStore";
import { STAR_SOURCE_USERDATA_KEY, type StarBatchSource } from "./newYearStarBatches";

/*
 * MFW-141 (story 17-16): the send ghost — the visitor's star drawn at the slot it will take (RITUAL_RELEASE only; the viewport mounts
 * it there). One plain Mesh with the batch material types (the design body material, or the tinted fallback sphere while the classic
 * loads): no new shader program. Its pose is derived from the parametric ghost and the zone count (invariant B). Static (DRAFT look:
 * a solid star, the Christmas precedent): no frame hook, tick or spring, so the reduced-motion branch is the camera cut (D7). Its own
 * StarAssetsProvider disposes the geometry and materials on unmount. MFW-142 (story 17-17): this mesh is the flying star too —
 * NewYearStarFlight sets a per-frame motion overlay through the handle (a rise from the plaza, a move blend, the twinkle scale); the
 * slot stays the one authority for where it rests, and reduced motion never sets a frame.
 */

export interface NewYearSendGhostHandle {
  /** Motion overlay (null = at rest on the shown slot). Per frame, allocation-free; no-op while hidden; the frame is kept across re-applies. */
  setMotion(frame: Readonly<HangMotionFrame<SkyGhost>> | null): void;
  /** The drawn star centre (rise-group local, posed) into `out`; false (out untouched) while hidden. */
  pointInto(out: { x: number; y: number; z: number }): boolean;
}

export interface NewYearSendGhostProps {
  readonly design: StarDesignId;
  readonly ghost: SkyGhost | null;
  /** Zones the sky draws (the viewport's view.zoneCount). */
  readonly zoneCount: number;
  /** Test seam, forwarded to the provider. */
  readonly loadDesign?: StarDesignLoad;
  /** Test seam; default: one Mesh per mount. */
  readonly mesh?: Mesh;
  /** MFW-142: the motion handle (set in a layout effect, cleared on unmount). */
  readonly handleRef?: RefObject<NewYearSendGhostHandle | null>;
}

/** What the mesh shows now and the cached world points of it (refreshed on an apply / a from change, never per frame). */
interface PoseCache {
  shown: SkyGhost | null;
  zoneCount: number;
  at: WorldVec3;
  /** The rest scale of the star on `shown`: the size the streamed star will have, so nothing pops when it takes over. */
  scale: number;
  frame: Readonly<HangMotionFrame<SkyGhost>> | null;
  fromGhost: SkyGhost | null;
  fromZoneCount: number;
  from: WorldVec3 | null;
  readonly pose: SkyStarPose;
}

const ORIGIN: WorldVec3 = Object.freeze({ x: 0, y: 0, z: 0 });

function createPoseCache(): PoseCache {
  return {
    shown: null,
    zoneCount: -1,
    at: ORIGIN,
    scale: SKY_STAR_WORLD_SCALE,
    frame: null,
    fromGhost: null,
    fromZoneCount: -1,
    from: null,
    pose: { x: 0, y: 0, z: 0, scale: SKY_STAR_WORLD_SCALE },
  };
}

/** Poses the mesh from the cached slot point and the kept frame (allocation-free once the `from` point is cached). */
function poseMesh(mesh: Mesh, cache: PoseCache): void {
  const frame = cache.frame;
  if (frame !== null && (frame.from !== cache.fromGhost || cache.fromZoneCount !== cache.zoneCount)) {
    cache.fromGhost = frame.from;
    cache.fromZoneCount = cache.zoneCount;
    const f = frame.from;
    cache.from = f !== null && f.zone <= cache.zoneCount ? skyCoordToWorld(NEW_YEAR_SKY, f.slot, f.zone, cache.zoneCount) : null;
  }
  const p = writeSkyStarFlightPose(cache.pose, cache.at, frame === null ? null : cache.from, NEW_YEAR_STAR_FLIGHT_ORIGIN_Y, frame, cache.scale);
  mesh.position.set(p.x, p.y, p.z);
  mesh.scale.setScalar(p.scale);
}

/** Writes the ghost mesh: geometry / material (body or fallback), visibility, the derived pose and the userData hooks. */
function applySendGhost(
  mesh: Mesh,
  assets: StarAssets,
  geometry: BufferGeometry | null,
  design: StarDesignId,
  ghost: SkyGhost | null,
  zoneCount: number,
  cache: PoseCache,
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
    cache.shown = shown;
    cache.zoneCount = zoneCount;
    cache.at = skyCoordToWorld(NEW_YEAR_SKY, shown.slot, shown.zone, zoneCount);
    cache.scale = SKY_STAR_WORLD_SCALE * skyStarSize(NEW_YEAR_SKY, shown.zone, shown.slot);
    cache.fromZoneCount = -1; // the `from` point depends on the zone count
    poseMesh(mesh, cache);
    mesh.rotation.set(0, 0, 0);
  } else {
    cache.shown = null;
  }
  mesh.userData[SEND_GHOST_USERDATA_KEY] = shown !== null ? skyGhostKey(shown) : "";
}

function SendGhostView({ design, ghost, zoneCount, mesh: meshProp, handleRef }: Omit<NewYearSendGhostProps, "loadDesign">): JSX.Element {
  const assets = useStarAssets();
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const { lod } = NEW_YEAR_STAR_TIERS[qualityTier];
  const geometry = useStarGeometry(design, lod);
  const [ownMesh] = useState(() => new Mesh());
  const mesh = meshProp ?? ownMesh;
  const invalidate = useThree((s) => s.invalidate);
  const cacheRef = useRef<PoseCache | null>(null);
  const cache = (cacheRef.current ??= createPoseCache());

  useLayoutEffect(() => {
    applySendGhost(mesh, assets, geometry, design, ghost, zoneCount, cache);
    invalidate();
  }, [mesh, assets, geometry, design, ghost, zoneCount, invalidate, cache]);

  // The motion handle: set when mounted, cleared on unmount (a null `handleRef` is the Christmas-free default).
  useLayoutEffect(() => {
    if (handleRef === undefined) return;
    const handle: NewYearSendGhostHandle = {
      setMotion(frame) {
        cache.frame = frame;
        if (cache.shown === null) return;
        poseMesh(mesh, cache);
      },
      pointInto(out) {
        if (cache.shown === null) return false;
        out.x = mesh.position.x;
        out.y = mesh.position.y;
        out.z = mesh.position.z;
        return true;
      },
    };
    handleRef.current = handle;
    return () => {
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [handleRef, mesh, cache]);

  return <primitive object={mesh} name={NEW_YEAR_SEND_GHOST_NAME} />;
}

/** The send ghost star (RITUAL_RELEASE). */
export function NewYearSendGhost({ loadDesign, ...rest }: NewYearSendGhostProps): JSX.Element {
  return (
    <StarAssetsProvider loadDesign={loadDesign} glow={SKY_STAR_GLOW}>
      <SendGhostView {...rest} />
    </StarAssetsProvider>
  );
}
