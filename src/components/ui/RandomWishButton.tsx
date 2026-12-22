"use client";

import type { JSX } from "react";
import { useDeviceStore } from "@/store/useDeviceStore";
import type { RandomWish } from "./useRandomWish";
import { WORLD_ROTATE_BUTTON_CLASSES } from "./WorldRotateButton";

export interface RandomWishButtonProps extends Pick<RandomWish, "phase" | "message" | "press"> {
  readonly label: string;
  readonly Icon: (props: { readonly className?: string }) => JSX.Element;
  /** Keeps its place and the focus, but does nothing now. */
  readonly disabled?: boolean;
}

/**
 * MFW-175, MFW-176: the round HUD button that opens someone's public wish at random. Pressed = on its way (another press calls it back).
 * `message` shows in the step panel; here it is only for screen readers.
 */
export function RandomWishButton({ label, Icon, phase, message, press, disabled = false }: RandomWishButtonProps) {
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const busy = phase === "loading";
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-pressed={phase === "flying"}
        aria-busy={busy}
        aria-disabled={disabled || undefined}
        className={`${WORLD_ROTATE_BUTTON_CLASSES} aria-pressed:bg-paper aria-pressed:ring-2 aria-pressed:ring-current`}
        onClick={disabled ? undefined : press}
      >
        <Icon className={busy || disabled ? "h-6 w-6 opacity-50" : undefined} />
      </button>
      {busy && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-full border-2 border-clay border-t-transparent ${reducedMotion ? "" : "animate-spin"}`}
        />
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {message}
      </p>
    </>
  );
}
