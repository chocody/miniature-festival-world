"use client";

import { useThree } from "@react-three/fiber";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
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
import type { TreeSlot } from "@/core/ritual/ritualStateMachine";
import { isTreeTierId, tierCountForBands, treeSlotKey, treeTierGeometry } from "@/core/world/growingTree";
import { treeSlotPlacement, writeTreeOrnamentMatrix } from "@/core/world/treeOrnaments";
import { useDeviceStore } from "@/store/useDeviceStore";

/*
 * MFW-107 (hang mode): one 1-instance InstancedMesh that shows the hang ghost, then the landing, then the visitor's own
 * ornament until the stream has it. Same material types as the MFW-104 batches (no new shader program, nothing transparent),
 * the same instance matrix (hook on the slot, +Z along the surface normal). Static under frameloop="demand": nothing animates,
 * so reduced motion has nothing to switch. The pose is derived from the slot and N, never stored (invariants A, B).
 */

export interface ChristmasHangMeshHandle {
  /** Shows the ornament on `slot` (a parametric lattice slot), or hides it (null). */
  show(slot: TreeSlot | null): void;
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

interface HangMeshInput {
  readonly design: OrnamentDesignId;
  readonly lod: OrnamentLod;
  readonly bodyMaterial: OrnamentBodyMaterial;
  readonly bandCount: number;
  readonly slot: TreeSlot | null;
}

/**
 * Writes the mesh for `slot` (null → count 0): the loaded design at `lod` with the tier's body material ("lambert" → the owned
 * Lambert, else the shared standard design material) or the fallback sphere; one instance matrix, hook on the slot. Per show only.
 */
function applyHangMesh({ mesh, lambert }: HangMeshOwned, assets: OrnamentAssets, input: HangMeshInput): void {
  const { design, lod, bodyMaterial, bandCount, slot } = input;
  const asset = assets.design(design, lod);
  if (asset) {
    mesh.geometry = asset.geometry;
    mesh.material = bodyMaterial === "lambert" ? lambert : assets.designMaterial;
  } else {
    mesh.geometry = assets.fallbackGeometry;
    mesh.material = assets.fallbackMaterial(design);
  }
  // A slot outside the bandCount tree (a band it does not draw yet) hides the mesh instead of throwing.
  if (slot === null || !isTreeTierId(CHRISTMAS_TREE, slot.tierId) || slot.tierId >= tierCountForBands(CHRISTMAS_TREE, bandCount)) {
    mesh.count = 0;
    delete mesh.userData[HANG_SLOT_USERDATA_KEY];
    return;
  }
  writeTreeOrnamentMatrix(
    mesh.instanceMatrix.array as Float32Array,
    0,
    treeSlotPlacement(CHRISTMAS_TREE, slot, HANG_PLACEMENT_ID, design),
    treeTierGeometry(CHRISTMAS_TREE, slot.tierId, bandCount).baseY,
    ORNAMENT_WORLD_SCALE,
    asset?.hook ?? ORNAMENT_DEFAULT_HOOK,
  );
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

  useLayoutEffect(() => {
    const apply = () => {
      applyHangMesh(owned, assets, { design, lod, bodyMaterial, bandCount, slot: slotRef.current });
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
    }),
    [],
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
