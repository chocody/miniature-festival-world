"use client";

import type { JSX, Ref } from "react";
import type { DirectionalLight } from "three";
import { LIGHT_PRESETS, type LightPresetId, type SceneLightPresetSpec } from "@/config/look.config";

export interface SceneLightingProps {
  readonly preset: LightPresetId;
  readonly shadows: boolean; // getSceneRenderSettings(tier).shadows
  readonly shadowMapSizePx: number;
  /** MFW-103: the tree camera rig moves the key light with the focus (the shadow frustum follows the view). */
  readonly keyLightRef?: Ref<DirectionalLight>;
  /** Per-event DAY/NIGHT presets (MFW-102); default LIGHT_PRESETS (the river). */
  readonly presets?: Readonly<Record<LightPresetId, SceneLightPresetSpec>>;
}

/**
 * World-fixed DAY / NIGHT light rig (MFW-47): background, hemisphere fill, ambient and one key light (sun / moon) with a
 * soft, never-black shadow (shadow.intensity < 1, PCF radius). Shared by the river and the Christmas tree scenes (split from
 * SceneLighting in MFW-100 so the tree chunk does not pull the krathong assets). A preset change is an instant cut (no
 * animation, so reduced motion needs no branch); no useFrame.
 */
export function SceneLightRig({ preset, shadows, shadowMapSizePx, keyLightRef, presets }: SceneLightingProps): JSX.Element {
  const p = (presets ?? LIGHT_PRESETS)[preset];
  return (
    <>
      <color attach="background" args={[p.background]} />
      <hemisphereLight color={p.hemisphere.skyColor} groundColor={p.hemisphere.groundColor} intensity={p.hemisphere.intensity} />
      <ambientLight color={p.ambient.color} intensity={p.ambient.intensity} />
      <directionalLight
        ref={keyLightRef}
        color={p.key.color}
        intensity={p.key.intensity}
        position={p.key.position}
        castShadow={shadows}
        shadow-mapSize={[shadowMapSizePx, shadowMapSizePx]}
        shadow-radius={p.key.shadow.radius}
        shadow-intensity={p.key.shadow.intensity}
        shadow-bias={p.key.shadow.bias}
        shadow-normalBias={p.key.shadow.normalBias}
      />
    </>
  );
}
