"use client";

import { useEffect, useRef } from "react";
import type { InteractionMode } from "@/core/interaction";
import { findTreeOrnamentAngleDeg } from "@/core/world/treeOrnaments";
import { useWorldStore } from "@/store/useWorldStore";

/*
 * MFW-111: Find My on the tall tree. findMyCreation (shared with Loy) loads the ornament's band, then sets
 * focusedCreationId and bumps focusRequestId; this hook turns that request into one camera flight to the ornament's band and yaw
 * (the shorter way) and exposes the mark. It only reads the world store (never writes a store and never opens the wish bubble or the
 * own popup: a later tap still can, MFW-112). The angle comes from the stored public coord (invariant A); nothing is persisted.
 */

export interface UseChristmasFindMyArgs {
  mode: InteractionMode | null;
  sceneShown: boolean;
  flyToTreeSlot: (band: number, angleDeg: number) => void;
}

export interface ChristmasFindMyState {
  readonly markedId: string | null;
  readonly requestId: number;
}

/** markedId = focusedCreationId while mode is WORLD_EXPLORE and the scene is shown, else null. requestId = focusRequestId. */
export function useChristmasFindMy({ mode, sceneShown, flyToTreeSlot }: UseChristmasFindMyArgs): ChristmasFindMyState {
  const focusedCreationId = useWorldStore((s) => s.focusedCreationId);
  const focusRequestId = useWorldStore((s) => s.focusRequestId);
  // The seen request starts at mount: a remount never flies (as the rotate button).
  const seenRequestIdRef = useRef(focusRequestId);
  const active = mode === "WORLD_EXPLORE" && sceneShown;

  useEffect(() => {
    if (seenRequestIdRef.current === focusRequestId) return;
    seenRequestIdRef.current = focusRequestId;
    if (!active || focusedCreationId === null) return;
    const { zoneItems, streamedZoneItems } = useWorldStore.getState();
    for (const list of [zoneItems, ...Object.values(streamedZoneItems)]) {
      const item = list.find((x) => x.id === focusedCreationId);
      if (!item) continue;
      const angle = findTreeOrnamentAngleDeg(list, focusedCreationId);
      if (angle !== null) flyToTreeSlot(item.zoneId, angle);
      return;
    }
  }, [focusRequestId, focusedCreationId, active, flyToTreeSlot]);

  return { markedId: active ? focusedCreationId : null, requestId: focusRequestId };
}
