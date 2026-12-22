"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import type { PickedWish } from "@/core/world/randomWish";
import { findTreeOrnamentCoord } from "@/core/world/treeOrnaments";
import { useWorldStore } from "@/store/useWorldStore";
import type { ChristmasGuidingStarHandle } from "./ChristmasGuidingStar";

/*
 * MFW-175: the flight to a gift's ornament, as Find My flies but without its mark (that one means "yours"). FlowRoot decides what to open
 * and opens the bubble; this side only leads there and says when it arrived or when the visitor took the camera.
 */

export interface GiftFlight extends PickedWish {
  readonly seq: number;
}

/** Scene prop (FlowRoot builds it), only in WORLD_EXPLORE. */
export interface ChristmasGiftProps {
  readonly flight: GiftFlight | null;
  /** The star landed. Never after a cancel. */
  readonly onArrive: (seq: number) => void;
  /** The visitor took the camera, or the ornament is gone. */
  readonly onCancel: () => void;
}

export interface UseGiftFlightArgs {
  readonly gift: ChristmasGiftProps | undefined;
  /** From useGiftCancel. */
  readonly leadingRef: RefObject<boolean>;
  readonly guidingStarRef: RefObject<ChristmasGuidingStarHandle | null>;
  /** Stable. */
  readonly flyToTreeSlot: (band: number, angleDeg: number) => void;
  /** Stable: the camera stays where it is. */
  readonly stopFlight: () => void;
  /** Changes when the canvas is made anew: the star is gone then, and so is the flight. */
  readonly canvasKey: string;
}

export interface GiftCancel {
  /** Stable: a drag, the rotate button, the navigator, the overview or Find My takes the camera. */
  readonly cancelGift: () => void;
  /** The star and the camera are on their way to a gift. */
  readonly leadingRef: RefObject<boolean>;
}

/** Apart from useGiftFlight because the camera hook needs cancelGift before it can fly. */
export function useGiftCancel(gift: ChristmasGiftProps | undefined): GiftCancel {
  const giftRef = useRef(gift);
  useLayoutEffect(() => {
    giftRef.current = gift;
  }, [gift]);
  const leadingRef = useRef(false);
  const cancelGift = useCallback(() => {
    leadingRef.current = false;
    giftRef.current?.onCancel();
  }, []);
  return { cancelGift, leadingRef };
}

/** Leads the star and the camera to each new `gift.flight`; a flight taken back while it runs stops both where they are. */
export function useGiftFlight({ gift, leadingRef, guidingStarRef, flyToTreeSlot, stopFlight, canvasKey }: UseGiftFlightArgs): void {
  const flight = gift?.flight ?? null;
  const onArrive = gift?.onArrive;
  const onCancel = gift?.onCancel;
  const stopBoth = useCallback(() => {
    guidingStarRef.current?.cancel();
    stopFlight();
  }, [guidingStarRef, stopFlight]);

  useEffect(() => {
    if (flight === null) return;
    const coord: NormalizedCylindricalCoord | null = findTreeOrnamentCoord(useWorldStore.getState().streamedZoneItems[flight.zoneId], flight.id);
    const star = guidingStarRef.current;
    if (coord === null || star === null) {
      onCancel?.();
      return;
    }
    flyToTreeSlot(flight.zoneId, coord.angleDeg);
    leadingRef.current = true;
    star.leadTo(coord, () => {
      leadingRef.current = false;
      onArrive?.(flight.seq);
    });
    return () => {
      // Still on its way: the button took it back. Any other end has already taken the star or the camera.
      if (!leadingRef.current) return;
      leadingRef.current = false;
      stopBoth();
    };
  }, [flight, onArrive, onCancel, guidingStarRef, leadingRef, flyToTreeSlot, stopBoth]);

  useEffect(
    () => () => {
      if (!leadingRef.current) return;
      leadingRef.current = false;
      stopBoth();
      onCancel?.();
    },
    [canvasKey, leadingRef, stopBoth, onCancel],
  );
}
