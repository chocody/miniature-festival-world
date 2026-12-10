"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import type { FestivalEventId } from "@/config/events";
import type { ChristmasOrnamentInspectProps } from "@/components/canvas3d/christmas/ornamentInspect";
import { isOwnedCreation } from "@/services/auth/ownedCreationHint";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import type { PublicCreation } from "@/services/api/creationTypes";
import { findInspectedOrnament, inspectDesignThumbnail, inspectTapOutcome, type InspectedCreation } from "./inspectedCreation";
import { InspectPopup } from "./InspectPopup";
import { OwnerWishSection } from "./OwnerWishSection";
import { OverlaySlot } from "./StageLayout";
import { WishBubble } from "./WishBubble";

/*
 * MFW-112 (backlog 16.26): tap a Christmas ornament → another person's open wish shows the fading bubble over it, an own ornament
 * opens the popup (design thumbnail, owner switch, private reveal). Main FlowRoot chunk; the canvas chunk only gets the scene prop.
 * Public data only (invariant C): the private text comes from PrivateWishReveal (POST /api/private-wish) and stays in its state.
 */

export interface OrnamentTap {
  readonly id: string;
  readonly seq: number;
}

export interface ChristmasOrnamentInspect {
  readonly tapped: OrnamentTap | null;
  /** The scene prop; undefined when disabled (CUSTOMIZE / RITUAL_RELEASE: hang mode owns the taps). */
  readonly scene: ChristmasOrnamentInspectProps | undefined;
  readonly bubbleRef: RefObject<HTMLDivElement | null>;
  readonly close: () => void;
  /** The overlay reports the id whose outcome is "bubble" (else null): only then does the scene mount the bubble anchor. */
  readonly reportBubble: (creationId: string | null) => void;
}

/** The tap state; it never subscribes to the world store, so FlowRoot does not re-render on streaming. */
export function useChristmasOrnamentInspect(enabled: boolean): ChristmasOrnamentInspect {
  const [tapped, setTapped] = useState<OrnamentTap | null>(null);
  const [reportedBubbleId, setReportedBubbleId] = useState<string | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  // Leaving WORLD_EXPLORE closes the bubble and popup (render-time reset).
  if (!enabled && tapped !== null) setTapped(null);
  if (!enabled && reportedBubbleId !== null) setReportedBubbleId(null);

  const onOrnamentTapped = useCallback((id: string) => {
    setTapped((previous) => ({ id, seq: (previous?.seq ?? 0) + 1 }));
  }, []);
  const close = useCallback(() => {
    setTapped(null);
    setReportedBubbleId(null);
  }, []);
  const reportBubble = useCallback((creationId: string | null) => setReportedBubbleId(creationId), []);

  // Only a "bubble" outcome of the current tap mounts the anchor (never a popup or a "none" tap).
  const bubbleId = enabled && tapped !== null && reportedBubbleId === tapped.id ? reportedBubbleId : null;
  const scene = useMemo<ChristmasOrnamentInspectProps | undefined>(
    () => (enabled ? { onOrnamentTapped, bubbleId, bubbleRef } : undefined),
    [enabled, bubbleId, onOrnamentTapped],
  );
  return { tapped: enabled ? tapped : null, scene, bubbleRef, close, reportBubble };
}

export interface ChristmasOrnamentInspectOverlayProps {
  readonly eventId: FestivalEventId;
  readonly tapped: OrnamentTap | null;
  readonly bubbleRef: RefObject<HTMLDivElement | null>;
  readonly onClose: () => void;
  /** Receives the tapped id while its outcome is "bubble", else null (the scene's anchor follows only a bubble). */
  readonly onBubbleChange: (creationId: string | null) => void;
  /** MFW-145: how the tapped id becomes public data to show; default findInspectedOrnament (the New Year stars pass findInspectedStar). */
  readonly findInspected?: (streamed: Readonly<Record<number, readonly PublicCreation[]>>, id: string) => InspectedCreation | null;
}

/** The bubble or the popup of the tapped ornament, re-derived from the store (a switch or reload patch shows); null otherwise. */
export function ChristmasOrnamentInspectOverlay({
  eventId,
  tapped,
  bubbleRef,
  onClose,
  onBubbleChange,
  findInspected = findInspectedOrnament,
}: ChristmasOrnamentInspectOverlayProps): JSX.Element | null {
  const streamed = useWorldStore((s) => s.streamedZoneItems);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const tappedId = tapped?.id ?? null;
  const inspected = useMemo(() => (tappedId === null ? null : findInspected(streamed, tappedId)), [streamed, tappedId, findInspected]);
  const outcome = inspected === null ? "none" : inspectTapOutcome(inspected, isOwnedCreation);

  // A tap with nothing to show (another person's closed wish, an id no longer streamed) ends the tap, so a later store change never
  // opens a bubble without a new tap. Otherwise tell the hook whether the anchor has a bubble to follow.
  useEffect(() => {
    if (tappedId === null) return;
    if (outcome === "none") onClose();
    else onBubbleChange(outcome === "bubble" ? tappedId : null);
  }, [tappedId, outcome, onClose, onBubbleChange]);

  if (tapped === null || inspected === null) return null;
  if (outcome === "bubble") {
    return (
      <WishBubble
        key={`${tapped.id}:${tapped.seq}`}
        creation={inspected}
        reducedMotion={reducedMotion}
        bubbleRef={bubbleRef}
        onDone={onClose}
      />
    );
  }
  if (outcome === "panel") {
    return (
      <OverlaySlot slot="sheet">
        <InspectPopup
          key={inspected.id}
          creation={inspected}
          onClose={onClose}
          designThumbnail={inspectDesignThumbnail(eventId, inspected.appearance)}
          ownerSection={<OwnerWishSection creation={inspected} />}
        />
      </OverlaySlot>
    );
  }
  return null;
}
