"use client";

import { useEffect, useState } from "react";
import { getMyCreationsVault, type MyCreationsVault } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";

const NO_BANDS: readonly number[] = Object.freeze([]);

const sameBands = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * MFW-110: the bands (zone ids) in which this device has unexpired ornaments of the current event: sorted, de-duplicated.
 * Reads ONLY `entry.zoneId` from the local vault (invariants A, C); [] on the server, without storage or on any vault error.
 */
export function useOwnedBands(
  vault?: Pick<MyCreationsVault, "list" | "subscribe">, // default getMyCreationsVault(), resolved in the effect only
  now: () => number = Date.now,
): readonly number[] {
  const eventId = useWorldStore((s) => s.eventId);
  const [bands, setBands] = useState<readonly number[]>(NO_BANDS);

  useEffect(() => {
    if (eventId === null) return;
    let source: Pick<MyCreationsVault, "list" | "subscribe"> | null;
    try {
      source = vault ?? getMyCreationsVault();
    } catch {
      source = null; // server / no storage: no marks
    }
    const refresh = () => {
      let next: readonly number[] = NO_BANDS;
      try {
        if (source !== null) next = [...new Set(source.list(eventId, now()).map((entry) => entry.zoneId))].sort((a, b) => a - b);
      } catch {
        next = NO_BANDS;
      }
      setBands((prev) => (sameBands(prev, next) ? prev : next));
    };
    // initial read of an external (device) store; the list is client-only and cannot be read during render
    refresh();
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = source?.subscribe(refresh);
    } catch {
      unsubscribe = undefined;
    }
    return () => unsubscribe?.();
  }, [eventId, vault, now]);

  return eventId === null ? NO_BANDS : bands;
}
