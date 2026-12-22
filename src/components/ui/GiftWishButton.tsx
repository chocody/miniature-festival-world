"use client";

import { CHRISTMAS_GIFT_COPY } from "@/config/events/christmas.copy";
import { useDeviceStore } from "@/store/useDeviceStore";
import { GiftIcon } from "./hudIcons";
import type { ChristmasGift } from "./useChristmasGift";
import { WORLD_ROTATE_BUTTON_CLASSES } from "./WorldRotateButton";

/**
 * MFW-175: opens someone's public wish at random. In the top-left HUD column. Pressed = on its way (another press calls it back). `message`
 * shows in the step panel; here it is only for screen readers.
 */
export function GiftWishButton({ phase, message, press }: Pick<ChristmasGift, "phase" | "message" | "press">) {
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const busy = phase === "loading";
  return (
    <div className="relative" data-testid="gift-wish" data-gift-phase={phase}>
      <button
        type="button"
        aria-label={CHRISTMAS_GIFT_COPY.button}
        aria-pressed={phase === "flying"}
        aria-busy={busy}
        className={`${WORLD_ROTATE_BUTTON_CLASSES} aria-pressed:bg-paper aria-pressed:ring-2 aria-pressed:ring-current`}
        onClick={press}
      >
        <GiftIcon className={busy ? "h-6 w-6 opacity-50" : undefined} />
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
    </div>
  );
}
