"use client";

import { CHRISTMAS_TREE_OVERVIEW_COPY } from "@/config/events/christmas.copy";
import { TreeIcon } from "./hudIcons";
import { WORLD_ROTATE_BUTTON_CLASSES } from "./WorldRotateButton";

/** MFW-173: pulls the camera back to the whole Christmas tree, and returns to where the visitor was. In the top-left HUD column. */
export function TreeOverviewButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={CHRISTMAS_TREE_OVERVIEW_COPY.button}
      aria-pressed={open}
      className={`${WORLD_ROTATE_BUTTON_CLASSES} aria-pressed:bg-paper aria-pressed:ring-2 aria-pressed:ring-current`}
      onClick={onToggle}
    >
      <TreeIcon />
    </button>
  );
}
