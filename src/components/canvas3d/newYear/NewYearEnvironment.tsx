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
import { NEW_YEAR_SKY_RISE_GROUP_NAME } from "./newYearSceneNames";

export interface NewYearEnvironmentProps {
  readonly tier: RenderTier;
  readonly shadows: boolean;
  readonly layout: SkyBackdropLayout;
  /** MFW-149: set to the clay "2027" InstancedMesh (the plaza effects write its emissive glow); cleared on unmount. */
  readonly sculptureRef?: RefObject<InstancedMesh | null>;
  /** MFW-143: the group SkyCameraRig moves after a zone-count growth (the sky rise). */
  readonly riseGroupRef?: Ref<Group>;
  /** MFW-143: zone-anchored children (wish stars, send ghost) that rise with the sky. */
  readonly children?: ReactNode;
}

/**
 * MFW-135: the static New Year shell — plaza, clay "2027" on its plinth (a village sign since MFW-165), sky gradient and background
 * stars (6 primitives, 6 draw calls). No useFrame, no pool: nothing animates, so reduced motion needs no branch. One asset set per tier, disposed on a tier
 * change and on unmount; a sky layout change only rewrites the gradient and the star matrices.
 * MFW-143: the background stars and the children sit in one rise group (the sky springs up when a zone is added); the gradient, the plaza and the "2027" stay put.
 */
export function NewYearEnvironment({ tier, shadows, layout, sculptureRef, riseGroupRef, children }: NewYearEnvironmentProps): JSX.Element {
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

  return (
    <>
      <primitive object={assets.skyGradient} />
      <group name={NEW_YEAR_SKY_RISE_GROUP_NAME} ref={riseGroupRef}>
        <primitive object={assets.backgroundStars} />
        {children}
      </group>
      <primitive object={assets.ground} />
      <primitive object={assets.ringPath} />
      <primitive object={assets.plinth} />
      <primitive object={assets.sculpture} />
    </>
  );
}
