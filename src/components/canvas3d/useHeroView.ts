"use client";

import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import type { CustomizeViewControl, InteractionAction, InteractionMode } from "@/core/interaction";
import { createHeroViewControl, type HeroViewControl } from "@/core/interaction/heroView";

export interface HeroView {
  /** One per viewport, stable. */
  readonly control: HeroViewControl;
  /** Stable identity (the input separator keeps the first onAction). */
  handleAction(action: InteractionAction): void;
}

/**
 * MFW-106 (Christmas), MFW-140 (shared with the New Year hero): routes the CUSTOMIZE drag / pinch actions and the customizer's rotate / zoom buttons into one hero view control.
 * Every other mode is a no-op (same gate as the river SceneViewport). No wheel zoom.
 */
export function useHeroView(
  mode: InteractionMode | null,
  viewControlRef: Ref<CustomizeViewControl> | undefined,
): HeroView {
  const modeRef = useRef<InteractionMode | null>(mode);
  useLayoutEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const hero = useMemo<HeroView>(() => {
    const control = createHeroViewControl();
    return {
      control,
      handleAction(action) {
        if (modeRef.current !== "CUSTOMIZE") return;
        if (action.type === "ROTATE_KRATHONG") control.drag(action.deltaX);
        else if (action.type === "PINCH_ZOOM") control.pinch(action.scale);
      },
    };
  }, []);
  const { control } = hero;

  useImperativeHandle(
    viewControlRef,
    () => ({
      rotate: (d) => {
        if (modeRef.current === "CUSTOMIZE") control.rotate(d);
      },
      zoom: (d) => {
        if (modeRef.current === "CUSTOMIZE") control.zoom(d);
      },
    }),
    [control],
  );
  return hero;
}
