"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type JSX, type ReactNode, type Ref, type RefObject } from "react";
import type { Group, InstancedMesh } from "three";
import type { RenderTier } from "@/config/performance.config";
import type { SkyBackdropLayout } from "@/core/world/skyBackdrop";
import {
  applyNewYearEnvironmentShadows,
  applyNewYearSkyBackdrop,
  createNewYearEnvironmentAssets,
} from "./newYearEnvironmentMeshes";
import { NEW_YEAR_PLAZA_TURN_GROUP_NAME, NEW_YEAR_SKY_RISE_GROUP_NAME } from "./newYearSceneNames";

export interface NewYearEnvironmentProps {
  readonly tier: RenderTier;
  readonly shadows: boolean;
  readonly layout: SkyBackdropLayout;
  /** MFW-149: set to the clay "2027" InstancedMesh (the plaza effects write its emissive glow); cleared on unmount. */
  readonly sculptureRef?: RefObject<InstancedMesh | null>;
  /** MFW-172: set to the light pools (the plaza effects light the one in front of the "2027"); cleared on unmount. */
  readonly lampPoolsRef?: RefObject<InstancedMesh | null>;
  /** MFW-178: set to the small background stars (SkyCameraRig keeps their size on screen while it zooms); cleared on unmount. */
  readonly backgroundStarsRef?: RefObject<InstancedMesh | null>;
  /** MFW-143: the group SkyCameraRig moves after a zone-count growth (the sky rise). */
  readonly riseGroupRef?: Ref<Group>;
  /** MFW-143: zone-anchored children (wish stars, send ghost) that rise with the sky. */
  readonly children?: ReactNode;
  /** MFW-167: the group the plaza turn rotates (the "2027" sign, its plinth and `plaza`). */
  readonly turnGroupRef?: Ref<Group>;
  /** MFW-167: the plaza objects that turn with the sign (the village and the plaza effects). */
  readonly plaza?: ReactNode;
}

/**
 * MFW-135: the static New Year shell — plaza, clay "2027" on its plinth (a village sign since MFW-165), sky gradient and background
 * stars (6 primitives, 6 draw calls). No useFrame, no pool: nothing animates, so reduced motion needs no branch. One asset set per tier, disposed on a tier
 * change and on unmount; a sky layout change only moves the top of the sky and rewrites the star matrices.
 * MFW-143: the background stars and the children sit in one rise group (the sky springs up when a zone is added); the gradient, the plaza and the "2027" stay put.
 * MFW-167: the "2027" sign, its plinth and `plaza` sit in one turn group (the plaza turntable); the ground disc with its
 * ring path is round about the plaza centre, so it stays out of it.
 * MFW-172: the lamps' light pools turn with the lamps; the sky, the horizon glow and the hills never turn or rise.
 */
export function NewYearEnvironment({
  tier,
  shadows,
  layout,
  sculptureRef,
  lampPoolsRef,
  backgroundStarsRef,
  riseGroupRef,
  children,
  turnGroupRef,
  plaza,
}: NewYearEnvironmentProps): JSX.Element {
  const assets = useMemo(() => createNewYearEnvironmentAssets(tier), [tier]);
  useEffect(() => () => assets.dispose(), [assets]);
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    applyNewYearSkyBackdrop(assets, layout, tier);
    invalidate();
  }, [assets, layout, tier, invalidate]);

  useLayoutEffect(() => {
    applyNewYearEnvironmentShadows(assets, shadows);
    invalidate();
  }, [assets, shadows, invalidate]);

  useLayoutEffect(() => {
    if (sculptureRef === undefined) return;
    const mesh = assets.sculpture;
    sculptureRef.current = mesh;
    return () => {
      if (sculptureRef.current === mesh) sculptureRef.current = null;
    };
  }, [assets, sculptureRef]);

  useLayoutEffect(() => {
    if (lampPoolsRef === undefined) return;
    const mesh = assets.lampPools;
    lampPoolsRef.current = mesh;
    return () => {
      if (lampPoolsRef.current === mesh) lampPoolsRef.current = null;
    };
  }, [assets, lampPoolsRef]);

  useLayoutEffect(() => {
    if (backgroundStarsRef === undefined) return;
    const mesh = assets.backgroundStars;
    backgroundStarsRef.current = mesh;
    return () => {
      if (backgroundStarsRef.current === mesh) backgroundStarsRef.current = null;
    };
  }, [assets, backgroundStarsRef]);

  return (
    <>
      <primitive object={assets.skyGradient} />
      <group name={NEW_YEAR_SKY_RISE_GROUP_NAME} ref={riseGroupRef}>
        <primitive object={assets.backgroundStars} />
        {children}
      </group>
      <primitive object={assets.ground} />
      <group name={NEW_YEAR_PLAZA_TURN_GROUP_NAME} ref={turnGroupRef}>
        <primitive object={assets.plinth} />
        <primitive object={assets.sculpture} />
        <primitive object={assets.lampPools} />
        {plaza}
      </group>
    </>
  );
}
