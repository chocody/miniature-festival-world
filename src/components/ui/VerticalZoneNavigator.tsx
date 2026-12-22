"use client";

import { useSyncExternalStore } from "react";
import { ZONE_ID_MIN } from "@/config/world.config";
import { getTreeTravel, watchTreeTravel } from "@/core/camera/treeTravel";
import { linearZoneCount } from "@/core/world/riverStretches";
import type { ZonePagination } from "@/services/api/zonePagination";
import { useWorldStore } from "@/store/useWorldStore";
import { BandGauge } from "./BandGauge";
import { useEventCopy } from "./EventCopyContext";
import { TreeRail } from "./TreeRail";
import { UI_CLASSES, UI_GLYPHS } from "./uiClasses";

/** MFW-179: its own layer while disabled: over the moving countdown Chrome otherwise paints the half-transparent button with square corners. */
const STEP_BUTTON_CLASS = `${UI_CLASSES.iconButton} disabled:will-change-[opacity]`;

/**
 * MFW-110: the vertical variant of the zone navigator for a linear-topology event (the tree): ▲ toward the star (band 1), ▼ toward the
 * newest band, a gauge between them. `jumpBy` (the registered travel driver) is the only action; the ends disable, they never wrap.
 * MFW-174: where the scene offers its tree for travelling (Christmas), the gauge is a small tree to drag.
 */
export function VerticalZoneNavigator({ pagination }: { readonly pagination: Pick<ZonePagination, "jumpBy" | "retry"> }) {
  const COPY = useEventCopy().zoneNav;
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const zoneCount = useWorldStore((s) => s.zoneCount);
  const zoneStatus = useWorldStore((s) => s.zoneStatus);
  const itemCount = useWorldStore((s) => s.zoneItems.length);
  const stretchIndex = useWorldStore((s) => s.currentStretchIndex);
  const locked = useWorldStore((s) => s.verticalTravelLocked);
  const travel = useSyncExternalStore(watchTreeTravel, getTreeTravel, () => null);
  const vertical = COPY.vertical;
  const bandCount = currentZoneId === null ? null : linearZoneCount(zoneCount, currentZoneId);
  const attrs = {
    "aria-label": COPY.navLabel,
    "data-testid": "zone-navigator",
    "data-nav-variant": "vertical",
    "data-travel-locked": String(locked),
    "data-zone-id": currentZoneId ?? undefined,
    "data-zone-count": bandCount ?? undefined,
    "data-zone-status": zoneStatus,
    "data-zone-item-count": itemCount,
    "data-stretch-index": stretchIndex,
  };
  if (vertical === null) return <nav hidden {...attrs} />; // defensive: every linear event has vertical copy (EW1)

  const showButtons = bandCount !== null && bandCount >= 2;
  const canGoUp = showButtons && currentZoneId !== null && currentZoneId > ZONE_ID_MIN;
  const canGoDown = showButtons && currentZoneId !== null && currentZoneId < bandCount;
  const text = zoneStatus === "error" ? COPY.error : currentZoneId === null ? COPY.loading : null;
  const visible = text !== null || showButtons;

  return (
    <nav hidden={!visible} {...attrs} className="flex flex-col items-center gap-2">
      {showButtons && (
        <button
          type="button"
          aria-label={vertical.up}
          className={STEP_BUTTON_CLASS}
          disabled={!canGoUp || locked}
          onClick={() => pagination.jumpBy(-1)}
        >
          <span aria-hidden="true">{UI_GLYPHS.up}</span>
        </button>
      )}
      {showButtons && (travel === null ? <BandGauge /> : <TreeRail travel={travel} locked={locked} />)}
      {text !== null && (
        <p aria-live="polite" className="px-2 text-center text-body font-medium text-ink">
          {text}
        </p>
      )}
      {zoneStatus === "error" && (
        <button type="button" className={UI_CLASSES.secondaryButton} onClick={() => void pagination.retry()}>
          {COPY.retry}
        </button>
      )}
      {showButtons && (
        <button
          type="button"
          aria-label={vertical.down}
          className={STEP_BUTTON_CLASS}
          disabled={!canGoDown || locked}
          onClick={() => pagination.jumpBy(1)}
        >
          <span aria-hidden="true">{UI_GLYPHS.down}</span>
        </button>
      )}
    </nav>
  );
}
