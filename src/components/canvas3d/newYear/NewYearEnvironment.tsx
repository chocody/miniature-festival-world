"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type JSX, type RefObject } from "react";
import type { InstancedMesh } from "three";
import type { RenderTier } from "@/config/performance.config";
import type { SkyBackdropLayout } from "@/core/world/skyBackdrop";
import {
  applyNewYearEnvironmentShadows,
  applyNewYearSkyBackdrop,
  createNewYearEnvironmentAssets,
} from "./newYearEnvironmentMeshes";

export interface NewYearEnvironmentProps {
  readonly tier: RenderTier;
  readonly shadows: boolean;
  readonly layout: SkyBackdropLayout;
  /** MFW-149: set to the clay "2027" InstancedMesh (the plaza effects write its emissive glow); cleared on unmount. */
  readonly sculptureRef?: RefObject<InstancedMesh | null>;
}

/**
 * MFW-135: the static New Year shell — plaza, clay "2027" on its plinth, sky gradient and background stars (6 primitives, 6 draw
 * calls). No useFrame, no pool: nothing animates, so reduced motion needs no branch. One asset set per tier, disposed on a tier
 * change and on unmount; a sky layout change only rewrites the gradient and the star matrices.
 */
export function NewYearEnvironment({ tier, shadows, layout, sculptureRef }: NewYearEnvironmentProps): JSX.Element {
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
      <primitive object={assets.backgroundStars} />
      <primitive object={assets.ground} />
      <primitive object={assets.ringPath} />
      <primitive object={assets.plinth} />
      <primitive object={assets.sculpture} />
    </>
  );
}
