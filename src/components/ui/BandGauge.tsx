"use client";

import type { ReactElement } from "react";
import type { MyCreationsVault } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";
import { useEventCopy } from "./EventCopyContext";
import { describeBandGauge } from "./bandGaugeModel";
import { useOwnedBands } from "./useOwnedBands";

/** DRAFT layout values (owner can adjust from the screenshots). Design tokens only; nothing animates, so reduced motion needs no branch. */
export const BAND_GAUGE_CLASSES = Object.freeze({
  root: "pointer-events-none relative h-[min(28dvh,12rem)] w-4 shrink-0",
  track: "absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 rounded-full bg-line",
  mark: "absolute left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-clay",
  thumb: "absolute left-1/2 h-2 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper bg-ink",
});

export interface BandGaugeProps {
  readonly vault?: Pick<MyCreationsVault, "list" | "subscribe">;
  readonly now?: () => number;
}

const pct = (fraction: number) => `${fraction * 100}%`;

/** MFW-110: slim vertical gauge: the current band on the tree (thumb) and this device's own bands (dots). Decorative; band numbers only. */
export function BandGauge({ vault, now }: BandGaugeProps): ReactElement | null {
  const navLabel = useEventCopy().zoneNav.navLabel;
  const zoneCount = useWorldStore((s) => s.zoneCount);
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const owned = useOwnedBands(vault, now);
  const model = describeBandGauge(zoneCount, currentZoneId, owned);
  if (model === null) return null;

  return (
    <div
      role="meter"
      data-testid="band-gauge"
      aria-label={navLabel}
      aria-valuemin={1}
      aria-valuemax={model.bandCount}
      aria-valuenow={model.band}
      data-band={model.band}
      data-band-count={model.bandCount}
      data-owned-bands={model.marks.map((m) => m.band).join(",")}
      className={BAND_GAUGE_CLASSES.root}
    >
      <div className={BAND_GAUGE_CLASSES.track} />
      {model.marks.map((m) => (
        <div
          key={m.band}
          data-testid="band-gauge-mark"
          data-band={m.band}
          className={BAND_GAUGE_CLASSES.mark}
          style={{ top: pct(m.fraction) }}
        />
      ))}
      <div data-testid="band-gauge-thumb" className={BAND_GAUGE_CLASSES.thumb} style={{ top: pct(model.thumbFraction) }} />
    </div>
  );
}
