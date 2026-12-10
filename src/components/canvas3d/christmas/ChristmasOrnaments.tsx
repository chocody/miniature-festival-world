"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type JSX } from "react";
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
import { createOrnamentMark, type ChristmasOrnamentMarkProps } from "./ornamentMark";

/*
 * MFW-104 (ornaments on the tree): every public ornament of the ornament bands hangs at its stored coord. Six instanced batches (one per
 * design) across the bands; each pose is derived from coord + band count whenever items, N, bands, tier or a load change (never
 * stored, never per frame: the scene is static under frameloop="demand", so reduced motion has nothing to switch). MFW-111: the one
 * exception is the Find My mark, one instance rewritten by a tick that TreeCameraRig's useFrame calls (reduced motion: the steady KRATHONG_MARK_CUE size at once).
 */

function ChristmasOrnamentBatchesView({
  layout,
  inspect,
  mark: markProps,
  markTickRef,
}: {
  readonly layout: GrowingTreeLayout;
  readonly inspect?: ChristmasOrnamentInspectProps;
  readonly mark?: ChristmasOrnamentMarkProps;
  /** = mark.tickRef, passed on its own so this view may write the ref (a ref nested in a prop object reads as immutable). */
  readonly markTickRef?: ChristmasOrnamentMarkProps["tickRef"];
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

  // MFW-111: the Find My mark (one per mount; plain scratch, nothing to dispose). Declared before the apply effect that binds it.
  const mark = useMemo(() => createOrnamentMark(), []);

  const bandCount = layout.bandCount;
  useLayoutEffect(() => {
    const input = { tree: CHRISTMAS_TREE, bandCount, plan, lod, bodyMaterial };
    applyChristmasOrnaments(batches, assets, input);
    mark.bind(batches, assets, input); // MFW-111: the rewrite reset the marked instance; re-resolve it
    invalidate();
  }, [batches, assets, plan, bandCount, lod, bodyMaterial, designVersion, invalidate, mark]);

  // MFW-111: Find My marks one ornament (no ring); TreeCameraRig's one useFrame drives the cue through `tickRef` (no useFrame here).
  const markedId = markProps?.markedId ?? null;
  const markRequestId = markProps?.requestId ?? 0;
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const reducedMotionRef = useRef(reducedMotion);
  useLayoutEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);
  useLayoutEffect(() => {
    mark.setMarked(markedId, performance.now());
    invalidate();
  }, [mark, markedId, markRequestId, invalidate]);
  useLayoutEffect(() => {
    if (!markTickRef) return;
    markTickRef.current = (nowMs, flying) => mark.tick(nowMs, flying, reducedMotionRef.current);
    invalidate();
    return () => {
      markTickRef.current = null;
    };
  }, [mark, markTickRef, invalidate]);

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

/**
 * The tree ornaments of the mounted window. `loadDesign`: tests inject a loader. `inspect`: tap-to-inspect (MFW-112, WORLD_EXPLORE only).
 * `mark`: the Find My mark (MFW-111).
 */
export function ChristmasOrnaments(props: {
  readonly layout: GrowingTreeLayout;
  readonly loadDesign?: OrnamentDesignLoad;
  readonly inspect?: ChristmasOrnamentInspectProps;
  readonly mark?: ChristmasOrnamentMarkProps;
}): JSX.Element {
  return (
    <OrnamentAssetsProvider loadDesign={props.loadDesign}>
      <ChristmasOrnamentBatchesView layout={props.layout} inspect={props.inspect} mark={props.mark} markTickRef={props.mark?.tickRef} />
    </OrnamentAssetsProvider>
  );
}
