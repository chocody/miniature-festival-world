"use client";

import { CHRISTMAS_GIFT_COPY } from "@/config/events/christmas.copy";
import { GiftIcon } from "./hudIcons";
import { RandomWishButton } from "./RandomWishButton";
import type { ChristmasGift } from "./useChristmasGift";

/** MFW-175: opens someone's public wish at random. In the top-left HUD column. */
export function GiftWishButton({ phase, message, press }: Pick<ChristmasGift, "phase" | "message" | "press">) {
  return (
    <div className="relative" data-testid="gift-wish" data-gift-phase={phase}>
      <RandomWishButton label={CHRISTMAS_GIFT_COPY.button} Icon={GiftIcon} phase={phase} message={message} press={press} />
    </div>
  );
}
