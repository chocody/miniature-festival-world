"use client";

import type { JSX, RefObject } from "react";
import type { InstancedMesh } from "three";
import { useDeviceStore } from "@/store/useDeviceStore";
import { InstancedPart } from "../InstancedPart";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES, newYearVillageParts } from "./newYearVillageLayout";

/**
 * MFW-136 (story 17-11): the snow-free ring village around the New Year plaza — plain-roofed houses with lit windows, green pines, lit
 * lamps and silhouette villagers (the last two tiers draw fewer villagers; none on LOW). Every part is one InstancedMesh.
 *
 * Static: no useFrame, no spring, no timer, no pool and no reduced-motion branch, so reduced motion changes nothing. Each
 * InstancedPart disposes its geometry and material on change and on unmount. Keys stay stable across a tier change, so a tier change
 * swaps only the shell and foliage geometries (the material objects are shared between variants) and unmounts the villager parts.
 */
export function NewYearVillage({
  shadows,
  pineClumpsRef,
}: {
  readonly shadows: boolean;
  /** MFW-166: the pine clump mesh, for the tap shake (NewYearPlazaFx writes it). */
  readonly pineClumpsRef?: RefObject<InstancedMesh | null>;
}): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  return (
    <group name={NEW_YEAR_VILLAGE_OBJECT_NAMES.root}>
      {newYearVillageParts(tier).map((d) => (
        <InstancedPart
          key={d.name}
          name={d.name}
          part={d.part}
          transforms={d.transforms}
          shadows={shadows}
          emissiveIntensity={d.emissiveIntensity}
          meshRef={d.name === NEW_YEAR_VILLAGE_OBJECT_NAMES.pineClumps ? pineClumpsRef : undefined}
        />
      ))}
    </group>
  );
}
