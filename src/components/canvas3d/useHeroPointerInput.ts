"use client";

import { useLayoutEffect, useMemo, useRef, type PointerEvent } from "react";
import {
  capturesOnPointerDown,
  createInputSeparator,
  type InputSeparator,
  type InteractionAction,
  type InteractionMode,
  type PointerSample,
} from "@/core/interaction";

export interface HeroPointerHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
}

export function pointSample(event: PointerEvent<HTMLElement>): PointerSample {
  return { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, target: null };
}

/** Fills a reused sample (pointer moves: no allocation per event). The separator never retains it. */
export function fillPointSample(event: PointerEvent<HTMLElement>, out: PointerSample): PointerSample {
  out.pointerId = event.pointerId;
  out.x = event.clientX;
  out.y = event.clientY;
  out.time = event.timeStamp;
  out.target = null;
  return out;
}

/**
 * MFW-140: pointer handlers of a hero-only viewport (the New Year star scene): one input separator per mode feeds drag / pinch
 * actions to `onAction`, and CUSTOMIZE captures the pointer on the section so a drag keeps tracking outside it. Handlers are
 * stable and read the latest `mode` and `onAction` through refs. No allocation per move. A null mode emits nothing.
 */
export function useHeroPointerInput(
  mode: InteractionMode | null,
  onAction: (action: InteractionAction) => void,
): HeroPointerHandlers {
  const modeRef = useRef(mode);
  const onActionRef = useRef(onAction);
  useLayoutEffect(() => {
    modeRef.current = mode;
    onActionRef.current = onAction;
  }, [mode, onAction]);

  // Mutable gesture state lives in a ref (written only from event handlers, never during render).
  const stateRef = useRef<{ separator: { mode: InteractionMode; input: InputSeparator } | null; moveSample: PointerSample | null }>({
    separator: null,
    moveSample: null,
  });

  return useMemo<HeroPointerHandlers>(() => {
    const state = stateRef.current;
    // The separator keeps the first callback it is given, so it gets a stable forwarder.
    const forward = (action: InteractionAction) => onActionRef.current(action);
    const current = () => (state.separator !== null && state.separator.mode === modeRef.current ? state.separator.input : null);

    return {
      onPointerDown(event) {
        const active = modeRef.current;
        if (active === null) return;
        if (state.separator?.mode !== active) state.separator = { mode: active, input: createInputSeparator(active, forward) };
        state.separator.input.pointerDown(pointSample(event));
        if (capturesOnPointerDown(active)) event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const input = current();
        if (input === null) return;
        state.moveSample ??= { pointerId: 0, x: 0, y: 0, time: 0, target: null };
        input.pointerMove(fillPointSample(event, state.moveSample));
      },
      onPointerUp(event) {
        const input = current();
        if (input === null) return;
        input.pointerUp(pointSample(event));
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      },
      onPointerCancel(event) {
        current()?.pointerCancel(event.pointerId);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      },
    };
  }, []);
}
