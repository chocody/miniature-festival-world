"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type JSX, type ReactNode, type Ref } from "react";
import type { Group, InstancedMesh } from "three";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { trunkBasePropAnchor, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { ChristmasVillage } from "@/components/models/christmas/ChristmasVillage";
import type { ChristmasPineMeshRefs } from "@/components/models/christmas/christmasVillageTaps";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "./christmasSceneNames";
import { applyChristmasTreeLayout, applyChristmasTreeShadows, createChristmasTreeAssets } from "./christmasTreeMeshes";
import { ChristmasOrnaments } from "./ChristmasOrnaments";
import type { ChristmasOrnamentInspectProps } from "./ornamentInspect";
import type { ChristmasOrnamentMarkProps } from "./ornamentMark";
import type { ChristmasPlazaTapHandlers } from "./plazaTaps";

const GIFT_PILE_ANCHOR = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
/** Reserved gift-pile anchor (the L16 prop-placement card puts the prop in it); never moves when the tree grows. */
export const GIFT_PILE_ANCHOR_POSITION: readonly [number, number, number] = Object.freeze([
  GIFT_PILE_ANCHOR.x,
  GIFT_PILE_ANCHOR.y,
  GIFT_PILE_ANCHOR.z,
] as const);

/**
 * The placeholder clay tree (MFW-100): trunk and snow ground with the newest band, crown and star with band 1, one InstancedMesh
 * for every mounted skirt tier. No useFrame, no springs (MFW-109: TreeCameraRig writes the rise group's Y after a growth). One asset
 * set per mount, disposed on unmount; R3F does not auto-dispose primitives, so a remount is safe.
 */
export function ChristmasTreeScene({
  layout,
  shadows,
  overview = false,
  plainSkirtRef,
  ornamentInspect,
  riseGroupRef,
  children,
  ornamentMark,
  plazaTaps,
  pineMeshes,
}: {
  readonly layout: GrowingTreeLayout;
  readonly shadows: boolean;
  /** MFW-173: the overview is open. The skirts then cast no shadow: from afar it is a ladder of arcs, cut off at the shadow map's edge. */
  readonly overview?: boolean;
  /** MFW-173: the tiers only an overview shows (the viewport hides them until the camera is far enough out). */
  readonly plainSkirtRef?: Ref<InstancedMesh>;
  /** MFW-112: ornament tap-to-inspect; FlowRoot passes it only in WORLD_EXPLORE. */
  readonly ornamentInspect?: ChristmasOrnamentInspectProps;
  /** MFW-109: the rise group (TreeCameraRig writes its Y while the tree rises after a growth). */
  readonly riseGroupRef?: Ref<Group>;
  /** MFW-109: tree-anchored children that rise with the tree (the hang mesh). */
  readonly children?: ReactNode;
  /** MFW-111: the Find My mark on one ornament (the viewport passes it; absent = no mark). */
  readonly ornamentMark?: ChristmasOrnamentMarkProps;
  /** MFW-114: plaza taps (WORLD_EXPLORE only): the snow ground launches the sky choice; the tree body blocks what is behind it. */
  readonly plazaTaps?: ChristmasPlazaTapHandlers;
  /** MFW-114: the pine meshes the tap shake writes (passed through to the village). */
  readonly pineMeshes?: ChristmasPineMeshRefs;
}): JSX.Element {
  const assets = useMemo(() => createChristmasTreeAssets(CHRISTMAS_TREE), []);
  useEffect(() => () => assets.dispose(), [assets]);
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    applyChristmasTreeLayout(assets, layout);
    invalidate();
  }, [assets, layout, invalidate]);

  useLayoutEffect(() => {
    applyChristmasTreeShadows(assets, shadows, !overview);
    invalidate();
  }, [assets, shadows, overview, invalidate]);

  return (
    <>
      {layout.baseMounted && (
        <>
          <primitive object={assets.ground} onClick={plazaTaps?.onGroundClick} />
          <primitive object={assets.ringPath} />
          <primitive object={assets.trunk} onClick={plazaTaps?.onTreeBodyClick} />
          <group name={CHRISTMAS_SCENE_OBJECT_NAMES.giftPileAnchor} position={GIFT_PILE_ANCHOR_POSITION as [number, number, number]} />
        </>
      )}
      <ChristmasVillage visible={layout.baseMounted} shadows={shadows} pineMeshes={pineMeshes} />
      {/* MFW-109: everything anchored to the tiers rises with the tree; ground, ring path, trunk and gift pile never move. */}
      <group name={CHRISTMAS_SCENE_OBJECT_NAMES.riseGroup} ref={riseGroupRef}>
        {layout.skirtTierBaseYs.length > 0 && <primitive object={assets.skirt} onClick={plazaTaps?.onTreeBodyClick} />}
        {layout.plainTierBaseYs.length > 0 && <primitive object={assets.plainSkirt} ref={plainSkirtRef} />}
        {layout.crownMounted && (
          <>
            <primitive object={assets.crown} onClick={plazaTaps?.onTreeBodyClick} />
            <primitive object={assets.star} onClick={plazaTaps?.onTreeBodyClick} />
          </>
        )}
        <ChristmasOrnaments layout={layout} inspect={ornamentInspect} mark={ornamentMark} />
        {children}
      </group>
      {/* /MFW-109 */}
    </>
  );
}
