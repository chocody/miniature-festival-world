"use client";

import { useEffect, useMemo } from "react";
import type { NewYearShootingStarProps } from "@/components/canvas3d/newYear/NewYearShootingStar";
import { NEW_YEAR_SHOOTING_STAR_COPY } from "@/config/events/newYear.copy";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { isShootingStarAllowed } from "@/core/effects/shootingStarSchedule";
import type { CountdownPhase } from "@/core/events/countdown";
import { zoneStarPlacements } from "@/core/world/skyStars";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import type { ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";
import { readSkyObstacles } from "./skyObstacles";
import { useRandomWish, type RandomWish, type RandomWishOptions } from "./useRandomWish";

/**
 * MFW-176 (backlog 17.36): the interface side of the New Year shooting star: when one may cross (isShootingStarAllowed), and what a tap on
 * it, or on its still button, opens (useRandomWish). The scene draws the star and times it. With nothing to open the star says nothing:
 * it was only decoration. The button does say so.
 */

export interface ShootingStarWish extends Pick<RandomWish, "phase" | "message" | "press"> {
  /** The final minute or the show: the button waits too. */
  readonly blocked: boolean;
  /** The scene props; undefined outside the shared world. */
  readonly star: NewYearShootingStarProps | undefined;
  readonly flight: RandomWish["scene"];
}

export interface ShootingStarWishOptions {
  /** The New Year shared world with its 3D scene. */
  readonly enabled: boolean;
  readonly inspect: ChristmasOrnamentInspect;
  /** The phase the scene shows, a replay's too (null = none known). */
  readonly countdownPhase: CountdownPhase | null;
  /** The list of the visitor's own stars is open. */
  readonly pickerOpen: boolean;
  /** Tests pass their own. */
  readonly random?: () => number;
}

const systemRandom = () => Math.random();

const isDrawn: RandomWishOptions["isDrawn"] = (id, zoneId, items) => zoneStarPlacements(NEW_YEAR_SKY, zoneId, items).some((p) => p.id === id);

export function useShootingStarWish({
  enabled,
  inspect,
  countdownPhase,
  pickerOpen,
  random = systemRandom,
}: ShootingStarWishOptions): ShootingStarWish {
  const { phase, message, press, start, cancel, cancelSearch, scene } = useRandomWish({
    enabled,
    inspect,
    isDrawn,
    copy: NEW_YEAR_SHOOTING_STAR_COPY,
    random,
  });
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const showRunning = countdownPhase === "final_minute" || countdownPhase === "show";

  useEffect(() => {
    if (showRunning) cancel();
  }, [showRunning, cancel]);

  // The navigator while the wish is still being looked for (once it flies, the scene notices).
  useEffect(
    () =>
      useWorldStore.subscribe((s, before) => {
        if (s.currentZoneId !== before.currentZoneId) cancelSearch();
      }),
    [cancelSearch],
  );

  const waiting = phase === "loading";
  const allowed = isShootingStarAllowed({
    exploring: enabled,
    showRunning,
    popupOpen: inspect.tapped !== null || pickerOpen,
    wishOnItsWay: phase !== "idle",
    reducedMotion,
  });
  const star = useMemo<NewYearShootingStarProps | undefined>(
    () => (enabled ? { allowed, waiting, onTapped: () => start(true), readObstacles: readSkyObstacles } : undefined),
    [enabled, allowed, waiting, start],
  );
  return { phase, message, press, blocked: showRunning, star, flight: scene };
}
