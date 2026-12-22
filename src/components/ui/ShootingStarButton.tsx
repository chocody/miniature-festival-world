"use client";

import { NEW_YEAR_SHOOTING_STAR_COPY } from "@/config/events/newYear.copy";
import { useDeviceStore } from "@/store/useDeviceStore";
import { ShootingStarIcon } from "./hudIcons";
import { RandomWishButton } from "./RandomWishButton";
import type { ShootingStarWish } from "./useShootingStarWish";

/**
 * MFW-176: what a tap on the shooting star does, as a still button in the top-left HUD column. With reduced motion no star crosses, so it
 * always shows. Otherwise it shows only while it has the focus: a keyboard or a screen reader cannot tap a star that flies by.
 */
export function ShootingStarButton({ phase, message, press, blocked }: Pick<ShootingStarWish, "phase" | "message" | "press" | "blocked">) {
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  return (
    <div
      data-testid="shooting-star-wish"
      data-shooting-star-phase={phase}
      className={reducedMotion ? undefined : "sr-only focus-within:not-sr-only"}
    >
      <div className="relative">
        <RandomWishButton
          label={NEW_YEAR_SHOOTING_STAR_COPY.button}
          Icon={ShootingStarIcon}
          phase={phase}
          message={message}
          press={press}
          disabled={blocked}
        />
      </div>
    </div>
  );
}
