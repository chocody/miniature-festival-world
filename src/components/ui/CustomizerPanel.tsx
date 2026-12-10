"use client";

import type { RefObject } from "react";
import type { FestivalEventId } from "@/config/events";
import { DESIGN_PICKER_REGULAR_MAX_TILES } from "@/config/customizer.config";
import { getDesignPicker } from "@/config/designPicker.config";
import { appearanceDesignId } from "@/core/customization";
import type { CustomizeViewControl } from "@/core/interaction";
import { selectBuilderAppearance, useBuilderStore } from "@/store/useBuilderStore";
import { STAGE_LAYOUT_CLASSES } from "./StageLayout";
import { PRIMARY_ACTION_PROPS, UI_CLASSES, UI_GLYPHS } from "./uiClasses";
import { useEventCopy } from "./EventCopyContext";

export interface CustomizerPanelProps {
  eventId: FestivalEventId | null;
  /** Dispatches FINISH_CUSTOMIZE. */
  onDone: () => void;
  /** Dispatches CANCEL_CREATE (DRAFT, MFW-154). */
  onCancel: () => void;
  /** Dispatches VISIT_WORLD (MFW-113); the button shows only when the event's `create.visit` copy is non-null. */
  onVisit?: () => void;
  /** null = no 3D view mounted (not profiled): rotate/zoom buttons and the gesture hint are hidden. */
  viewControlRef: RefObject<CustomizeViewControl | null> | null;
}

/**
 * MFW-78 design tiles: thumbnail only, no text (owner: minimal UI). Tokens only. Tile = thumbnail + 2 × (2 px padding + 2 px border):
 * a 48 px thumbnail (size-12) gives 56 px, and five tiles and four 8 px gaps (312 px) fit the 312 px content width of the floating
 * bar at 360 px (336 px bar, 12 px padding). MFW-106: a row of more than DESIGN_PICKER_REGULAR_MAX_TILES tiles (the six ornaments)
 * uses a 36 px thumbnail (size-9) = 44 px tiles, six + five 8 px gaps = 304 px, still the 44 px touch target.
 */
const DESIGN_TILE_CLASSES = Object.freeze({
  base: "min-h-11 min-w-11 shrink-0 rounded-card border-2 p-0.5 transition-colors motion-reduce:transition-none",
  on: "border-clay bg-clay-soft",
  off: "border-line bg-paper hover:bg-clay-soft",
});

function ViewButton({ label, glyph, onPress }: { label: string; glyph: string; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className={UI_CLASSES.iconButton}
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
}

/**
 * Floating bottom-bar customizer (backlog 4.2, MFW-83: centred, a gutter above the bottom edge, not a full-width sheet): one row of the five krathong design thumbnails (MFW-78, replaces the part tabs),
 * rotate/zoom buttons, "ถัดไป"; a DRAFT close control (MFW-154) and, for events with `create.visit`, a secondary
 * 'ดูต้นไม้' action (MFW-113) both go back to the world without releasing.
 */
export function CustomizerPanel({ eventId, onDone, onCancel, onVisit, viewControlRef }: CustomizerPanelProps) {
  const eventCopy = useEventCopy();
  const COPY = eventCopy.customizer;
  const visitLabel = onVisit ? eventCopy.create.visit : null;
  const picker = getDesignPicker(eventId);
  const appearance = useBuilderStore((s) => (eventId === null ? null : selectBuilderAppearance(s, eventId)));
  const chooseDesign = useBuilderStore((s) => s.chooseDesign);
  const chosenDesign = appearance === null ? null : appearanceDesignId(appearance);
  const thumbClass = picker !== null && picker.ids.length > DESIGN_PICKER_REGULAR_MAX_TILES ? "size-9" : "size-12";

  return (
    <section
      aria-label={COPY.panelLabel}
      data-testid="customizer-panel"
      tabIndex={-1} // MFW-154: FlowRoot moves focus here after START_CREATE
      className={`${STAGE_LAYOUT_CLASSES.floatBar} touch-manipulation`}
    >
      <div className="flex items-start gap-2">
        {viewControlRef && <p className={`${UI_CLASSES.caption} min-w-0 flex-1`}>{COPY.gestureHint}</p>}
        {visitLabel !== null && (
          <button
            type="button"
            data-testid="customizer-visit"
            onClick={onVisit}
            className={`${UI_CLASSES.secondaryButton} ml-auto`}
          >
            {visitLabel}
          </button>
        )}
        <button
          type="button"
          aria-label={eventCopy.create.cancel}
          data-testid="customizer-close"
          onClick={onCancel}
          className={visitLabel === null ? `${UI_CLASSES.iconButton} ml-auto` : UI_CLASSES.iconButton}
        >
          <span aria-hidden="true">{UI_GLYPHS.close}</span>
        </button>
      </div>
      {eventId !== null && picker !== null && (
        <div role="group" aria-label={COPY.designGroupLabel} className="flex justify-center gap-2">
          {picker.ids.map((id) => {
            const pressed = chosenDesign === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={picker.label(id)}
                aria-pressed={pressed}
                data-design-id={id}
                // The result is ignored on purpose: the tiles only offer catalogue values, so a failure is unreachable.
                onClick={() => chooseDesign(eventId, id)}
                className={`${DESIGN_TILE_CLASSES.base} ${pressed ? DESIGN_TILE_CLASSES.on : DESIGN_TILE_CLASSES.off}`}
              >
                <span
                  aria-hidden="true"
                  className={`block ${thumbClass} rounded-field bg-cover bg-center`}
                  style={{ backgroundImage: `url(${picker.thumbnailUrl(id)})` }}
                />
              </button>
            );
          })}
        </div>
      )}
      <div className="flex items-center gap-2">
        {viewControlRef && (
          <div role="group" aria-label={COPY.viewGroupLabel} className="flex gap-1">
            <ViewButton label={COPY.rotateLeft} glyph="⟲" onPress={() => viewControlRef.current?.rotate(-1)} />
            <ViewButton label={COPY.rotateRight} glyph="⟳" onPress={() => viewControlRef.current?.rotate(1)} />
            <ViewButton label={COPY.zoomIn} glyph="+" onPress={() => viewControlRef.current?.zoom(1)} />
            <ViewButton label={COPY.zoomOut} glyph="−" onPress={() => viewControlRef.current?.zoom(-1)} />
          </div>
        )}
        <button
          {...PRIMARY_ACTION_PROPS}
          type="button"
          onClick={onDone}
          className={`${UI_CLASSES.primaryButton} ml-auto transition-colors motion-reduce:transition-none`}
        >
          {COPY.done}
        </button>
      </div>
    </section>
  );
}
