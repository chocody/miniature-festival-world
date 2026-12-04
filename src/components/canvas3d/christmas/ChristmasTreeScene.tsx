"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type JSX } from "react";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { trunkBasePropAnchor, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { ChristmasVillage } from "@/components/models/christmas/ChristmasVillage";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "./christmasSceneNames";
import { applyChristmasTreeLayout, applyChristmasTreeShadows, createChristmasTreeAssets } from "./christmasTreeMeshes";
import { ChristmasOrnaments } from "./ChristmasOrnaments";
import type { ChristmasOrnamentInspectProps } from "./ornamentInspect";
import type { ChristmasOrnamentMarkProps } from "./ornamentMark";

const GIFT_PILE_ANCHOR = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
/** Reserved gift-pile anchor (the L16 prop-placement card puts the prop in it); never moves when the tree grows. */
export const GIFT_PILE_ANCHOR_POSITION: readonly [number, number, number] = Object.freeze([
  GIFT_PILE_ANCHOR.x,
  GIFT_PILE_ANCHOR.y,
  GIFT_PILE_ANCHOR.z,
] as const);

/**
 * The placeholder clay tree (MFW-100): trunk and snow ground with the newest band, crown and star with band 1, one InstancedMesh
 * for every mounted skirt tier. Nothing moves (no useFrame, no springs), so reduced motion changes nothing. One asset set per
 * mount, disposed on unmount; R3F does not auto-dispose primitives, so a remount is safe.
 */
export function ChristmasTreeScene({
  layout,
  shadows,
  ornamentInspect,
  ornamentMark,
}: {
  readonly layout: GrowingTreeLayout;
  readonly shadows: boolean;
  /** MFW-112: ornament tap-to-inspect; FlowRoot passes it only in WORLD_EXPLORE. */
  readonly ornamentInspect?: ChristmasOrnamentInspectProps;
  /** MFW-111: the Find My mark on one ornament (the viewport passes it; absent = no mark). */
  readonly ornamentMark?: ChristmasOrnamentMarkProps;
}): JSX.Element {
  const assets = useMemo(() => createChristmasTreeAssets(CHRISTMAS_TREE), []);
  useEffect(() => () => assets.dispose(), [assets]);
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    applyChristmasTreeLayout(assets, layout);
    invalidate();
  }, [assets, layout, invalidate]);

  useLayoutEffect(() => {
    applyChristmasTreeShadows(assets, shadows);
    invalidate();
  }, [assets, shadows, invalidate]);

  return (
    <>
      {layout.baseMounted && (
        <>
          <primitive object={assets.ground} />
          <primitive object={assets.ringPath} />
          <primitive object={assets.trunk} />
          <group name={CHRISTMAS_SCENE_OBJECT_NAMES.giftPileAnchor} position={GIFT_PILE_ANCHOR_POSITION as [number, number, number]} />
        </>
      )}
      <ChristmasVillage visible={layout.baseMounted} shadows={shadows} />
      {layout.skirtTierBaseYs.length > 0 && <primitive object={assets.skirt} />}
      {layout.crownMounted && (
        <>
          <primitive object={assets.crown} />
          <primitive object={assets.star} />
        </>
      )}
      <ChristmasOrnaments layout={layout} inspect={ornamentInspect} mark={ornamentMark} />
    </>
  );
}
