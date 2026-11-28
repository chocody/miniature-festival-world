"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, type JSX } from "react";
import { useKrathongAssets } from "@/components/models/loyKrathong";
import { LIGHT_PRESETS } from "@/config/look.config";
import { applyFlameGlow } from "./sceneLook";
import { SceneLightRig, type SceneLightingProps } from "./SceneLightRig";

export type { SceneLightingProps } from "./SceneLightRig";

/**
 * The river scene's lights (MFW-47): the shared SceneLightRig, plus the preset's flame glow written into the shared flame
 * material. A preset change is an instant cut (no animation, so reduced motion needs no branch); no useFrame.
 */
export function SceneLighting(props: SceneLightingProps): JSX.Element {
  const { preset } = props;
  const assets = useKrathongAssets();
  const invalidate = useThree((s) => s.invalidate);

  useLayoutEffect(() => {
    applyFlameGlow(assets.material("flame"), LIGHT_PRESETS[preset].flame.emissiveIntensity);
    invalidate();
  }, [assets, preset, invalidate]);

  return <SceneLightRig {...props} />;
}
