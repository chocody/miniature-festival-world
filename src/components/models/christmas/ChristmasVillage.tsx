"use client";

import { useMemo, type JSX } from "react";
import { InstancedPart } from "@/components/canvas3d/InstancedPart";
import { useResolvedLightPreset } from "@/components/ui/useResolvedLightPreset";
import { TIER_BUDGETS } from "@/config/performance.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { ChristmasProps } from "./ChristmasProps";
import { CHRISTMAS_VILLAGE_OBJECT_NAMES, christmasVillageParts } from "./christmasVillageLayout";
import type { ChristmasPineMeshRefs } from "./christmasVillageTaps";

/**
 * MFW-105 (winter village): the winter village around the plaza — snowed-in houses, snowy pines, lamps and silhouette villagers
 * (instanced, tier LOD) plus the owner's snowman and gift pile. Always mounted, shown only with the tree base (`visible`), so
 * travelling up and down creates nothing. Static: no useFrame, no springs, so reduced motion changes nothing. Every InstancedPart
 * and the prop assets dispose what they created on unmount.
 */
export function ChristmasVillage({
  visible,
  shadows,
  pineMeshes,
}: {
  readonly visible: boolean;
  readonly shadows: boolean;
  /** MFW-114: the pine clump / snow cap meshes, for the tap shake (ChristmasVillageTaps). */
  readonly pineMeshes?: ChristmasPineMeshRefs;
}): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  const preset = useResolvedLightPreset();
  const tierShadows = shadows && TIER_BUDGETS[tier].shadows;
  const draws = useMemo(() => christmasVillageParts(tier, preset), [tier, preset]);
  return (
    <group name={CHRISTMAS_VILLAGE_OBJECT_NAMES.root} visible={visible}>
      {draws.map((d) => (
        <InstancedPart
          key={d.name}
          name={d.name}
          part={d.part}
          transforms={d.transforms}
          shadows={tierShadows}
          materialKind={d.materialKind}
          emissiveIntensity={d.emissiveIntensity}
          meshRef={
            d.name === CHRISTMAS_VILLAGE_OBJECT_NAMES.pineClumps
              ? pineMeshes?.clumps
              : d.name === CHRISTMAS_VILLAGE_OBJECT_NAMES.pineSnowCaps
                ? pineMeshes?.snowCaps
                : undefined
          }
        />
      ))}
      <ChristmasProps visible={visible} shadows={tierShadows} />
    </group>
  );
}
