"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type JSX, type RefObject } from "react";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS, SKY_STAR_GLOW, STAR_TWINKLE } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import type { InteractionMode } from "@/core/interaction";
import { collectSkyStars, skyStarZones } from "@/core/world/skyStars";
import { StarAssetsProvider, useStarAssets } from "@/components/models/newYear/StarAssetsProvider";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { SCENE_EFFECT_CLOCK } from "../effects/SceneEffects";
import { useIdleRedraw } from "../idleRedraw";
import { NewYearStarMark } from "./NewYearStarMark";
import {
  applyNewYearStars,
  createNewYearStarBatches,
  NEW_YEAR_STARS_GROUP_NAME,
  STAR_ZONES_USERDATA_KEY,
  writeNewYearStarTwinkle,
} from "./newYearStarBatches";
import { NewYearStarInspect } from "./NewYearStarInspect";
import type { NewYearStarInspectProps, StarBubbleTick } from "./starInspect";

/*
 * MFW-138 (story 17-13): every public wish star of the star zones shines at its stored PLANAR_ZONE coord. Three instanced batches
 * (one per design) across the zones; each pose is derived from coord + zone count whenever items, N, zones, tier or a load change
 * (never stored). The slow twinkle (HIGH / MEDIUM, not under reduced motion) rewrites the scale diagonal through `tickRef`, which the
 * viewport runs from SkyCameraRig's frame (the canvas keeps one frame loop); this component registers no frame hook, spring or pool.
 * Redraws for the twinkle come from the shared idle-redraw ticker, in WORLD_EXPLORE only.
 */

/** Called once per drawn frame while the twinkle runs; returns false (it never keeps the demand loop running by itself). */
export type NewYearStarsTick = () => boolean;

export interface NewYearStarsProps {
  /** The sky view of the viewport (`view.zoneCount`, `view.zone`). */
  readonly zoneCount: number;
  readonly zone: number;
  readonly mode: InteractionMode | null;
  readonly tickRef: RefObject<NewYearStarsTick | null>;
  /** Tests inject a loader (forwarded to this component's own StarAssetsProvider). */
  readonly loadDesign?: StarDesignLoad;
  /** Twinkle clock (ms); default SCENE_EFFECT_CLOCK. */
  readonly now?: () => number;
  /** MFW-145: the tap pick and the bubble anchor (WORLD_EXPLORE only; undefined = no tap plane, nothing else changes). */
  readonly inspect?: NewYearStarInspectProps;
}

function NewYearStarBatchesView({
  zoneCount,
  zone,
  mode,
  tickRef,
  now = SCENE_EFFECT_CLOCK,
  inspect,
}: Omit<NewYearStarsProps, "loadDesign">): JSX.Element {
  const assets = useStarAssets();
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const profiled = useDeviceStore((s) => s.profiled);
  const streamedZoneItems = useWorldStore((s) => s.streamedZoneItems);
  const invalidate = useThree((s) => s.invalidate);

  const tier = NEW_YEAR_STAR_TIERS[qualityTier];
  const { lod, renderedZoneMax } = tier;
  const zones = useMemo(() => skyStarZones({ zoneCount, zone }, renderedZoneMax), [zoneCount, zone, renderedZoneMax]);
  const plan = useMemo(() => collectSkyStars(NEW_YEAR_SKY, zones, streamedZoneItems), [zones, streamedZoneItems]);

  // One batch set per asset set; no-latch dispose (MFW-100 pattern), so StrictMode's simulated unmount is harmless.
  const batches = useMemo(() => createNewYearStarBatches(assets), [assets]);
  useEffect(() => () => batches.dispose(), [batches]);

  const version = useSyncExternalStore(assets.subscribe, assets.getVersion, assets.getVersion);

  // Files only for the designs present, at the tier LOD, once the tier is decided (procedural designs load nothing).
  useEffect(() => {
    if (!profiled) return;
    for (const d of STAR_DESIGN_IDS) if (plan.byDesign[d].length > 0) assets.requestDesign(d, lod);
  }, [assets, profiled, plan, lod]);

  const twinkleOn = tier.twinkle && !reducedMotion && plan.total > 0;

  // The rest pose; re-run when the twinkle stops so the scale diagonal is rewritten to rest.
  useLayoutEffect(() => {
    applyNewYearStars(batches, assets, { sky: NEW_YEAR_SKY, zoneCount, plan, lod });
    invalidate();
  }, [batches, assets, plan, zoneCount, lod, version, twinkleOn, invalidate]);

  // MFW-145: the bubble anchor rides this tick (set by NewYearStarInspect while a bubble is open); true asks for one more frame.
  const bubbleTickRef = useRef<StarBubbleTick | null>(null);
  const bubbleOpen = inspect?.bubbleId != null;

  useLayoutEffect(() => {
    if (!twinkleOn && !bubbleOpen) return;
    const tick: NewYearStarsTick = () => {
      if (twinkleOn) writeNewYearStarTwinkle(batches, now(), STAR_TWINKLE);
      return bubbleTickRef.current?.() ?? false;
    };
    tickRef.current = tick;
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [batches, twinkleOn, bubbleOpen, now, tickRef]);

  useIdleRedraw(twinkleOn && mode === "WORLD_EXPLORE" ? tier.idleRedrawIntervalMs : null);

  const userData = useMemo(() => ({ [STAR_ZONES_USERDATA_KEY]: zones.join(",") }), [zones]);

  return (
    <group name={NEW_YEAR_STARS_GROUP_NAME} userData={userData}>
      <NewYearStarMark batches={batches} plan={plan} />
      {STAR_DESIGN_IDS.filter((d) => plan.byDesign[d].length > 0).map((d) => (
        <primitive key={d} object={batches.meshes[d]} />
      ))}
      {inspect && <NewYearStarInspect batches={batches} plan={plan} zoneCount={zoneCount} inspect={inspect} bubbleTickRef={bubbleTickRef} />}
    </group>
  );
}

/** The wish stars of the streamed sky zones. */
export function NewYearStars({ loadDesign, ...rest }: NewYearStarsProps): JSX.Element {
  return (
    <StarAssetsProvider loadDesign={loadDesign} glow={SKY_STAR_GLOW}>
      <NewYearStarBatchesView {...rest} />
    </StarAssetsProvider>
  );
}
