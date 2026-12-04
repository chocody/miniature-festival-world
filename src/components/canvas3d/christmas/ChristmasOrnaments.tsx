"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore, type JSX } from "react";
import { ORNAMENT_TIERS, TREE_RENDERED_BAND_MAX } from "@/config/events/christmas.ornaments.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import type { GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { collectOrnamentInstances, ornamentBands } from "@/core/world/treeOrnaments";
import { OrnamentAssetsProvider, useOrnamentAssets } from "@/components/models/christmas/OrnamentAssetsProvider";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import {
  applyChristmasOrnaments,
  CHRISTMAS_ORNAMENTS_GROUP_NAME,
  createChristmasOrnamentBatches,
  ORNAMENT_BANDS_USERDATA_KEY,
} from "./christmasOrnamentBatches";
import { OrnamentBubbleAnchor } from "./OrnamentBubbleAnchor";
import { createOrnamentClickHandlers, type ChristmasOrnamentInspectProps } from "./ornamentInspect";

/*
 * MFW-104 (ornaments on the tree): every public ornament of the ornament bands hangs at its stored coord. Six instanced batches (one per
 * design) across the bands; each pose is derived from coord + band count whenever items, N, bands, tier or a load change (never
 * stored, never per frame: the scene is static under frameloop="demand", so reduced motion has nothing to switch).
 */

function ChristmasOrnamentBatchesView({
  layout,
  inspect,
}: {
  readonly layout: GrowingTreeLayout;
  readonly inspect?: ChristmasOrnamentInspectProps;
}): JSX.Element {
  const assets = useOrnamentAssets();
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const profiled = useDeviceStore((s) => s.profiled);
  const streamedZoneItems = useWorldStore((s) => s.streamedZoneItems);
  const invalidate = useThree((s) => s.invalidate);

  const renderedBandMax = TREE_RENDERED_BAND_MAX[qualityTier];
  const bands = useMemo(() => ornamentBands(layout, renderedBandMax), [layout, renderedBandMax]);
  const plan = useMemo(() => collectOrnamentInstances(CHRISTMAS_TREE, bands, streamedZoneItems), [bands, streamedZoneItems]);
  const { lod, bodyMaterial } = ORNAMENT_TIERS[qualityTier];

  // One batch set per asset set; no-latch dispose (MFW-100 pattern), so StrictMode's simulated unmount is harmless.
  const batches = useMemo(() => createChristmasOrnamentBatches(assets), [assets]);
  useEffect(() => () => batches.dispose(), [batches]);

  const designVersion = useSyncExternalStore(assets.subscribeDesigns, assets.getDesignVersion, assets.getDesignVersion);

  // Files only for the designs present, at the tier LOD, once the tier is decided; the fallback sphere shows meanwhile.
  useEffect(() => {
    if (!profiled) return;
    for (const d of ORNAMENT_DESIGN_IDS) if (plan.byDesign[d].length > 0) assets.requestDesign(d, lod);
  }, [assets, profiled, plan, lod]);

  const bandCount = layout.bandCount;
  useLayoutEffect(() => {
    applyChristmasOrnaments(batches, assets, { tree: CHRISTMAS_TREE, bandCount, plan, lod, bodyMaterial });
    invalidate();
  }, [batches, assets, plan, bandCount, lod, bodyMaterial, designVersion, invalidate]);

  const userData = useMemo(() => ({ [ORNAMENT_BANDS_USERDATA_KEY]: bands.join(",") }), [bands]);

  // MFW-112: taps inspect only while FlowRoot passes `inspect` (WORLD_EXPLORE); without handlers R3F never raycasts the batches.
  const onOrnamentTapped = inspect?.onOrnamentTapped;
  const clickHandlers = useMemo(
    () => (onOrnamentTapped ? createOrnamentClickHandlers(batches, onOrnamentTapped) : null),
    [batches, onOrnamentTapped],
  );

  return (
    <group name={CHRISTMAS_ORNAMENTS_GROUP_NAME} userData={userData}>
      {ORNAMENT_DESIGN_IDS.filter((d) => plan.byDesign[d].length > 0).map((d) => (
        <primitive key={d} object={batches.meshes[d]} onClick={clickHandlers?.[d]} />
      ))}
      {inspect && inspect.bubbleId !== null && (
        <OrnamentBubbleAnchor batches={batches} bubbleId={inspect.bubbleId} bubbleRef={inspect.bubbleRef} />
      )}
    </group>
  );
}

/** The tree ornaments of the mounted window. `loadDesign`: tests inject a loader. `inspect`: tap-to-inspect (MFW-112, WORLD_EXPLORE only). */
export function ChristmasOrnaments(props: {
  readonly layout: GrowingTreeLayout;
  readonly loadDesign?: OrnamentDesignLoad;
  readonly inspect?: ChristmasOrnamentInspectProps;
}): JSX.Element {
  return (
    <OrnamentAssetsProvider loadDesign={props.loadDesign}>
      <ChristmasOrnamentBatchesView layout={props.layout} inspect={props.inspect} />
    </OrnamentAssetsProvider>
  );
}
