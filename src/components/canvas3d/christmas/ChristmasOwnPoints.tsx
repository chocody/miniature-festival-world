"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useState, type JSX, type RefObject } from "react";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { LightPresetId } from "@/config/look.config";
import { treeTopY } from "@/core/camera/treeRig";
import { ownTreePoints } from "@/core/world/ownTreePoints";
import { getMyCreationsVault, type MyCreationEntry } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import { applyOwnPointsPreset, createOwnPointsMesh, showOwnPoints, writeOwnPoints } from "./ownPointsMesh";

/*
 * MFW-173: this device's own ornaments as gold points in the overview. Mounted only while the overview shows; a child of the tree's rise
 * group. It reads ids and band numbers from the device's list and coords from the streamed items; it requests and stores nothing.
 */

/** One frame: the zoom (CSS px per world unit) and how far out the view is (0 → 1). */
export type OwnPointsFrameTick = (zoom: number, share: number) => void;

export interface ChristmasOwnPointsProps {
  readonly bandCount: number;
  readonly lightPreset: LightPresetId;
  readonly tickRef: RefObject<OwnPointsFrameTick | null>;
}

const NO_ENTRIES: readonly MyCreationEntry[] = Object.freeze([]);

function readOwnEntries(): readonly MyCreationEntry[] {
  try {
    return getMyCreationsVault().list("christmas", Date.now());
  } catch {
    return NO_ENTRIES; // no storage: no points
  }
}

export function ChristmasOwnPoints({ bandCount, lightPreset, tickRef }: ChristmasOwnPointsProps): JSX.Element {
  const streamed = useWorldStore((s) => s.streamedZoneItems);
  const invalidate = useThree((s) => s.invalidate);
  const [own, setOwn] = useState(readOwnEntries);
  useEffect(() => {
    try {
      return getMyCreationsVault().subscribe(() => setOwn(readOwnEntries()));
    } catch {
      return undefined;
    }
  }, []);
  const points = useMemo(() => ownTreePoints(CHRISTMAS_TREE, bandCount, own, streamed), [bandCount, own, streamed]);
  const assets = useMemo(() => createOwnPointsMesh(), []);
  useEffect(() => () => assets.dispose(), [assets]);

  useLayoutEffect(() => {
    applyOwnPointsPreset(assets, lightPreset);
    writeOwnPoints(assets, points);
    invalidate();
  }, [assets, lightPreset, points, invalidate]);

  useLayoutEffect(() => {
    tickRef.current = (zoom, share) => showOwnPoints(assets, zoom, share);
    return () => {
      tickRef.current = null;
    };
  }, [assets, tickRef]);

  return <primitive object={assets.mesh} position-y={treeTopY(CHRISTMAS_TREE_BAND_METRICS, bandCount)} />;
}
