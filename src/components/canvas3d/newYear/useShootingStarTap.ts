"use client";

import { useMemo, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { DRAG_START_DISTANCE_PX } from "@/config/interaction.config";
import type { NewYearShootingStarHandle } from "./NewYearShootingStar";

/*
 * MFW-176: a press that starts on the shooting star. Tested on the pointer down, for the star flies on under the finger. A tap opens a wish;
 * a drag pans the sky as anywhere else. Either way the click that follows goes no further, so it picks no wish star and lights no firework.
 */

type Point = Pick<PointerEvent<HTMLElement>, "pointerId" | "button" | "clientX" | "clientY">;

export interface ShootingStarTap {
  readonly pointerDown: (event: Point) => void;
  readonly pointerUp: (event: Point) => void;
  /** A drag, a pinch or a twist began, or the pointer was lost: no tap. */
  readonly drop: () => void;
  readonly onClickCapture: (event: Pick<MouseEvent, "stopPropagation">) => void;
}

/** All handlers are stable. */
export function useShootingStarTap(starRef: RefObject<NewYearShootingStarHandle | null>): ShootingStarTap {
  const stateRef = useRef({ pressed: false, swallowClick: false, pointerId: 0, x: 0, y: 0 });
  return useMemo(
    () => ({
      pointerDown(event) {
        const s = stateRef.current;
        // Not with another mouse button; a second finger ends the first one's press.
        s.pressed = !s.pressed && !(event.button > 0) && starRef.current?.hits(event.clientX, event.clientY) === true;
        s.swallowClick = s.pressed;
        s.pointerId = event.pointerId;
        s.x = event.clientX;
        s.y = event.clientY;
      },
      pointerUp(event) {
        const s = stateRef.current;
        if (!s.pressed || event.pointerId !== s.pointerId) return;
        s.pressed = false;
        if (Math.hypot(event.clientX - s.x, event.clientY - s.y) < DRAG_START_DISTANCE_PX) starRef.current?.tap();
      },
      drop() {
        stateRef.current.pressed = false;
      },
      onClickCapture(event) {
        const s = stateRef.current;
        if (!s.swallowClick) return;
        s.swallowClick = false;
        event.stopPropagation();
      },
    }),
    [starRef],
  );
}
