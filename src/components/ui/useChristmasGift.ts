"use client";

import { CHRISTMAS_GIFT_COPY } from "@/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { bandOrnamentPlacements } from "@/core/world/treeOrnaments";
import type { ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";
import { useRandomWish, type RandomWish, type RandomWishOptions, type RandomWishPhase } from "./useRandomWish";

/** MFW-175 (backlog 16.51): the gift button. A press opens a random ornament's public wish (useRandomWish); the guiding star leads there. */

export type GiftPhase = RandomWishPhase;
export type ChristmasGift = RandomWish;

const systemRandom = () => Math.random();

const isDrawn: RandomWishOptions["isDrawn"] = (id, zoneId, items) => bandOrnamentPlacements(CHRISTMAS_TREE, zoneId, items).some((p) => p.id === id);

/** `enabled`: the Christmas shared world with its 3D scene. `random`: tests pass their own. */
export function useChristmasGift(enabled: boolean, inspect: ChristmasOrnamentInspect, random: () => number = systemRandom): ChristmasGift {
  return useRandomWish({ enabled, inspect, isDrawn, copy: CHRISTMAS_GIFT_COPY, random });
}
