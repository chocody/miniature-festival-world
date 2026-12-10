"use client";

import { useThree } from "@react-three/fiber";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type RefObject,
  type JSX,
  type Ref,
} from "react";
import { InstancedMesh, MeshLambertMaterial } from "three";
import { OrnamentAssetsProvider, useOrnamentAssets } from "@/components/models/christmas/OrnamentAssetsProvider";
import type { OrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import { CHRISTMAS_HANG_MESH_NAME, HANG_SLOT_USERDATA_KEY } from "@/config/events/christmas.hang.config";
import { ORNAMENT_DEFAULT_HOOK, ORNAMENT_TIERS, type OrnamentBodyMaterial } from "@/config/events/christmas.ornaments.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DEFAULT_DESIGN, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ORNAMENT_DESIGN_BODY_MATERIAL, ORNAMENT_WORLD_SCALE, type OrnamentLod } from "@/config/ornamentModels.config";
import type { OrnamentHookAnchor } from "@/core/customization/ornamentDesignGlb";
import type { HangMotionFrame } from "@/core/effects/treeHangMotion";
import type { TreeSlot } from "@/core/ritual/ritualStateMachine";
import { isTreeTierId, tierCountForBands, treeSlotKey, treeTierGeometry } from "@/core/world/growingTree";
import {
  treeSlotPlacement,
  writeTreeOrnamentMatrix,
  writeTreeOrnamentMatrixPosed,
  type TreeOrnamentPlacement,
  type TreeOrnamentPose,
} from "@/core/world/treeOrnaments";
import { useDeviceStore } from "@/store/useDeviceStore";

/*
 * MFW-107 (hang mode): one 1-instance InstancedMesh that shows the hang ghost, then the landing, then the visitor's own
 * ornament until the stream has it. Same material types as the MFW-104 batches (no new shader program, nothing transparent),
 * the same instance matrix (hook on the slot, +Z along the surface normal). MFW-108: no longer static — ChristmasHangMotion sets a
 * per-frame motion overlay (flight offset, server-move blend, swing) through setMotion; the slot stays the one authority for where it
 * hangs (show), the motion only adds to it, and reduced motion never sets a frame. The pose is derived from the slot, the motion
 * frame and N, never stored (invariants A, B).
 */

export interface ChristmasHangMeshHandle {
  /** Shows the ornament on `slot` (a parametric lattice slot), or hides it (null). */
  show(slot: TreeSlot | null): void;
  /**
   * MFW-108: the motion overlay of the shown ornament (null = at rest on its slot). Per frame and allocation-free: rewrites only the
   * instance matrix; a no-op while hidden. The frame is kept, so show() / a bandCount change keep the pose.
   */
  setMotion(frame: Readonly<HangMotionFrame> | null): void;
  /** MFW-108: the shown slot's hook point (rise-group local space) into `out`; false (out untouched) while hidden. */
  slotPointInto(out: { x: number; y: number; z: number }): boolean;
}

export interface ChristmasHangMeshProps {
  readonly design: OrnamentDesignId;
  readonly bandCount: number;
  readonly handleRef: Ref<ChristmasHangMeshHandle>;
  /** Test seam, forwarded to the provider. */
  readonly loadDesign?: OrnamentDesignLoad;
}

/** The id written into the placement (never shown, never persisted). */
const HANG_PLACEMENT_ID = "hang";

interface HangMeshOwned {
  readonly mesh: InstancedMesh;
  readonly lambert: MeshLambertMaterial;
}

/** Placement + tier base Y of the shown slot and of the motion's `from` slot; refreshed on a slot / from / N change, never per frame. */
interface HangPoseCache {
  slot: TreeSlot | null;
  bandCount: number;
  placement: TreeOrnamentPlacement | null;
  baseY: number;
  hook: OrnamentHookAnchor;
  fromSlot: TreeSlot | null;
  fromBandCount: number;
  fromPlacement: TreeOrnamentPlacement | null;
  fromBaseY: number;
  /** Reused pose (no allocation per frame). */
  readonly pose: TreeOrnamentPose;
}

function createHangPoseCache(): HangPoseCache {
  return {
    slot: null,
    bandCount: -1,
    placement: null,
    baseY: 0,
    hook: ORNAMENT_DEFAULT_HOOK,
    fromSlot: null,
    fromBandCount: -1,
    fromPlacement: null,
    fromBaseY: 0,
    pose: { from: null, fromTierBaseY: 0, blend: 1, out: 0, up: 0, swingRad: 0 },
  };
}

/** The ref's pose cache, created on first use (never during render). */
function poseCacheOf(ref: RefObject<HangPoseCache | null>): HangPoseCache {
  return (ref.current ??= createHangPoseCache());
}

/** A slot the bandCount tree draws (else the mesh could not place it). */
function drawnSlot(slot: TreeSlot | null, bandCount: number): slot is TreeSlot {
  return slot !== null && isTreeTierId(CHRISTMAS_TREE, slot.tierId) && slot.tierId < tierCountForBands(CHRISTMAS_TREE, bandCount);
}

/**
 * Writes instance 0 from the cached placement: the exact MFW-107 matrix at rest (frame null), else the posed matrix (the from slot
 * cached on its identity and N). Allocation-free.
 */
function writeHangMatrix(mesh: InstancedMesh, cache: HangPoseCache, design: OrnamentDesignId, frame: Readonly<HangMotionFrame> | null): void {
  const placement = cache.placement;
  if (placement === null) return;
  const out = mesh.instanceMatrix.array as Float32Array;
  if (frame === null) {
    writeTreeOrnamentMatrix(out, 0, placement, cache.baseY, ORNAMENT_WORLD_SCALE, cache.hook);
    return;
  }
  if (frame.from !== cache.fromSlot || cache.fromBandCount !== cache.bandCount) {
    cache.fromSlot = frame.from;
    cache.fromBandCount = cache.bandCount;
    const from = frame.from;
    if (drawnSlot(from, cache.bandCount)) {
      cache.fromPlacement = treeSlotPlacement(CHRISTMAS_TREE, from, HANG_PLACEMENT_ID, design);
      cache.fromBaseY = treeTierGeometry(CHRISTMAS_TREE, from.tierId, cache.bandCount).baseY;
    } else {
      cache.fromPlacement = null;
      cache.fromBaseY = 0;
    }
  }
  const pose = cache.pose;
  pose.from = cache.fromPlacement;
  pose.fromTierBaseY = cache.fromBaseY;
  pose.blend = frame.blend;
  pose.out = frame.out;
  pose.up = frame.up;
  pose.swingRad = frame.swingRad;
  writeTreeOrnamentMatrixPosed(out, 0, placement, cache.baseY, ORNAMENT_WORLD_SCALE, cache.hook, pose);
}

interface HangMeshInput {
  readonly design: OrnamentDesignId;
  readonly lod: OrnamentLod;
  readonly bodyMaterial: OrnamentBodyMaterial;
  readonly bandCount: number;
  readonly slot: TreeSlot | null;
}

/**
 * Writes the mesh for `slot` (null → count 0): the loaded design at `lod` with the tier's body material ("lambert" → the owned
 * Lambert, else the shared standard design material) or the fallback sphere; one instance matrix, hook on the slot (MFW-108: plus the
 * kept motion frame). Per show only.
 */
function applyHangMesh(
  { mesh, lambert }: HangMeshOwned,
  assets: OrnamentAssets,
  input: HangMeshInput,
  cache: HangPoseCache,
  frame: Readonly<HangMotionFrame> | null,
): void {
  const { design, lod, bodyMaterial, bandCount, slot } = input;
  const asset = assets.design(design, lod);
  if (asset) {
    mesh.geometry = asset.geometry;
    mesh.material = bodyMaterial === "lambert" ? lambert : assets.designMaterial;
  } else {
    mesh.geometry = assets.fallbackGeometry;
    mesh.material = assets.fallbackMaterial(design);
  }
  cache.hook = asset?.hook ?? ORNAMENT_DEFAULT_HOOK;
  // MFW-161: nothing (not the fallback sphere) while the design's model is still loading.
  mesh.visible = asset !== null || !assets.designPending(design, lod);
  // A slot outside the bandCount tree (a band it does not draw yet) hides the mesh instead of throwing.
  if (!drawnSlot(slot, bandCount)) {
    mesh.count = 0;
    cache.slot = null;
    cache.placement = null;
    delete mesh.userData[HANG_SLOT_USERDATA_KEY];
    return;
  }
  if (slot !== cache.slot || bandCount !== cache.bandCount || cache.placement === null) {
    cache.slot = slot;
    cache.bandCount = bandCount;
    cache.placement = treeSlotPlacement(CHRISTMAS_TREE, slot, HANG_PLACEMENT_ID, design);
    cache.baseY = treeTierGeometry(CHRISTMAS_TREE, slot.tierId, bandCount).baseY;
  }
  writeHangMatrix(mesh, cache, design, frame);
  mesh.count = 1;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.userData[HANG_SLOT_USERDATA_KEY] = treeSlotKey(slot);
}

function HangMeshView({ design, bandCount, handleRef }: Omit<ChristmasHangMeshProps, "loadDesign">): JSX.Element {
  const assets = useOrnamentAssets();
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const profiled = useDeviceStore((s) => s.profiled);
  const invalidate = useThree((s) => s.invalidate);
  const { lod, bodyMaterial } = ORNAMENT_TIERS[qualityTier];
  const designVersion = useSyncExternalStore(assets.subscribeDesigns, assets.getDesignVersion, assets.getDesignVersion);

  // One mesh (and one Lambert body material, the batches' program key) per asset set; no-latch dispose (MFW-100 pattern).
  const owned = useMemo<HangMeshOwned>(() => {
    // The initial material is replaced by the first apply (the design never re-creates the mesh).
    const mesh = new InstancedMesh(assets.fallbackGeometry, assets.fallbackMaterial(ORNAMENT_DEFAULT_DESIGN), 1);
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = CHRISTMAS_HANG_MESH_NAME;
    const { color, vertexColors } = ORNAMENT_DESIGN_BODY_MATERIAL;
    return { mesh, lambert: new MeshLambertMaterial({ color, vertexColors }) };
  }, [assets]);
  useEffect(
    () => () => {
      owned.mesh.dispose();
      owned.lambert.dispose();
    },
    [owned],
  );

  useEffect(() => {
    if (profiled) assets.requestDesign(design, lod);
  }, [assets, profiled, design, lod]);

  const slotRef = useRef<TreeSlot | null>(null);
  const applyRef = useRef<() => void>(() => {});
  /** MFW-108: the last motion frame (null = at rest) and the pose cache. */
  const frameRef = useRef<Readonly<HangMotionFrame> | null>(null);
  const cacheRef = useRef<HangPoseCache | null>(null);
  const designRef = useRef(design);

  useLayoutEffect(() => {
    designRef.current = design;
    const cache = poseCacheOf(cacheRef);
    cache.slot = null; // a new design / lod / asset set re-derives the placement once
    const apply = () => {
      applyHangMesh(owned, assets, { design, lod, bodyMaterial, bandCount, slot: slotRef.current }, cache, frameRef.current);
      invalidate();
    };
    applyRef.current = apply;
    apply();
  }, [owned, assets, design, lod, bodyMaterial, bandCount, designVersion, invalidate]);

  useImperativeHandle(
    handleRef,
    () => ({
      show(slot: TreeSlot | null) {
        slotRef.current = slot;
        applyRef.current();
      },
      setMotion(frame: Readonly<HangMotionFrame> | null) {
        frameRef.current = frame;
        const mesh = owned.mesh;
        if (mesh.count === 0) return;
        writeHangMatrix(mesh, poseCacheOf(cacheRef), designRef.current, frame);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      },
      slotPointInto(out: { x: number; y: number; z: number }) {
        const cache = poseCacheOf(cacheRef);
        const p = cache.placement;
        if (owned.mesh.count === 0 || p === null) return false;
        out.x = p.x;
        out.y = cache.baseY + p.yAboveTierBase;
        out.z = p.z;
        return true;
      },
    }),
    [owned],
  );

  return <primitive object={owned.mesh} name={CHRISTMAS_HANG_MESH_NAME} />;
}

/** The hang ghost / landing / own ornament (RITUAL_RELEASE and WORLD_EXPLORE). `loadDesign`: tests inject a loader. */
export function ChristmasHangMesh({ loadDesign, ...props }: ChristmasHangMeshProps): JSX.Element {
  return (
    <OrnamentAssetsProvider loadDesign={loadDesign}>
      <HangMeshView {...props} />
    </OrnamentAssetsProvider>
  );
}
