"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, type JSX } from "react";
import { NEW_YEAR_CONSTELLATION_LINE_MATERIAL, NEW_YEAR_CONSTELLATION_TIERS } from "@/config/events/newYear.constellations.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS } from "@/config/events/newYear.stars.config";
import { skyConstellationEdges } from "@/core/world/skyConstellations";
import { skyStarZones } from "@/core/world/skyStars";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { createMatteMaterial } from "../geometry";
import {
  applyConstellationZoneLines,
  createConstellationZoneLines,
  NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
} from "./newYearConstellationLines";

/*
 * MFW-150 (story 17-25): faint constellation lines. Each sky zone of the star window gets one static LineSegments that links every
 * star to its nearest earlier star. The links are derived from the public coords and createdAt at render time (invariants A, B) and
 * the geometry is rewritten only when the zone's stars or the zone count change. Nothing moves, so there is no frame hook, spring,
 * pool or idle redraw, and no reduced-motion branch. On LOW nothing is mounted or allocated; leaving the window, a drop to LOW
 * and unmount dispose each zone's geometry and the shared material.
 */

export interface NewYearConstellationsProps {
  /** The sky view of the viewport (`view.zoneCount`, `view.zone`). */
  readonly zoneCount: number;
  readonly zone: number;
}

const EMPTY: readonly PublicCreation[] = Object.freeze([]);

function NewYearConstellationZone({
  zoneId,
  zoneCount,
  items,
  material,
}: {
  readonly zoneId: number;
  readonly zoneCount: number;
  readonly items: readonly PublicCreation[] | undefined;
  readonly material: ReturnType<typeof createMatteMaterial>;
}): JSX.Element {
  const invalidate = useThree((s) => s.invalidate);
  const lines = useMemo(() => createConstellationZoneLines(zoneId, material), [zoneId, material]);
  // No-latch dispose (StrictMode's simulated unmount is harmless: the geometry re-uploads on the next draw).
  useEffect(() => () => lines.dispose(), [lines]);
  const edges = useMemo(() => skyConstellationEdges(NEW_YEAR_SKY, zoneId, items ?? EMPTY), [zoneId, items]);
  useLayoutEffect(() => {
    applyConstellationZoneLines(lines, NEW_YEAR_SKY, zoneCount, edges);
    invalidate();
  }, [lines, zoneCount, edges, invalidate]);
  return <primitive object={lines.mesh} />;
}

function NewYearConstellationLines({ zoneCount, zone }: NewYearConstellationsProps): JSX.Element {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const streamedZoneItems = useWorldStore((s) => s.streamedZoneItems);
  const { renderedZoneMax } = NEW_YEAR_STAR_TIERS[qualityTier];
  const zones = useMemo(() => skyStarZones({ zoneCount, zone }, renderedZoneMax), [zoneCount, zone, renderedZoneMax]);
  const material = useMemo(() => createMatteMaterial(NEW_YEAR_CONSTELLATION_LINE_MATERIAL), []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group name={NEW_YEAR_CONSTELLATIONS_GROUP_NAME}>
      {zones.map((zoneId) => (
        <NewYearConstellationZone key={zoneId} zoneId={zoneId} zoneCount={zoneCount} items={streamedZoneItems[zoneId]} material={material} />
      ))}
    </group>
  );
}

/** The constellation lines of the streamed sky zones; nothing on LOW. */
export function NewYearConstellations(props: NewYearConstellationsProps): JSX.Element | null {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  if (!NEW_YEAR_CONSTELLATION_TIERS[qualityTier].lines) return null;
  return <NewYearConstellationLines {...props} />;
}
