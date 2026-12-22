"use client";

import type { EventCountdownCopy } from "@/config/events/eventCopy.config";
import { ReplayIcon, StopIcon } from "./hudIcons";
import { UI_CLASSES } from "./uiClasses";

/**
 * MFW-177: top right, above the digits; from md left of the side panel (w-96). While the zone navigator shows a message (11rem at most)
 * the label wraps in the width that is left. DRAFT layout (spec silent).
 */
export const SHOW_REPLAY_BUTTON_CLASS = [
  UI_CLASSES.floating,
  "pointer-events-auto fixed top-[max(var(--spacing-gutter),env(safe-area-inset-top))] right-[max(var(--spacing-gutter),env(safe-area-inset-right))]",
  "md:right-[calc(max(var(--spacing-gutter),env(safe-area-inset-right))+24rem+var(--spacing-gutter))]",
  "inline-flex min-h-11 min-w-11 items-center gap-2 rounded-full px-4 py-1 text-left text-body leading-5 font-semibold text-balance hover:bg-paper",
  "max-lg:[[data-overlay-slot=top]:has(nav:not([hidden])_p)~&]:max-w-[calc(100dvw-13.5rem)] max-lg:[[data-overlay-slot=top]:has(nav:not([hidden])_p)~&]:px-3",
].join(" ");

export interface ShowReplayButtonProps {
  readonly copy: Pick<EventCountdownCopy, "replay" | "stopReplay">;
  readonly playing: boolean;
  readonly onToggle: () => void;
}

/** One button for both: it stays in place and keeps the focus, so the way to stop is where the visitor just tapped. */
export function ShowReplayButton({ copy, playing, onToggle }: ShowReplayButtonProps) {
  const Icon = playing ? StopIcon : ReplayIcon;
  return (
    <button
      type="button"
      data-testid="show-replay"
      data-show-replay={playing ? "playing" : "idle"}
      onClick={onToggle}
      className={SHOW_REPLAY_BUTTON_CLASS}
    >
      <Icon className="h-5 w-5 shrink-0 text-clay" />
      <span>{playing ? copy.stopReplay : copy.replay}</span>
    </button>
  );
}
