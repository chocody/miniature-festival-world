"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type ReactElement } from "react";
import { CHRISTMAS_TREE_RAIL_COPY as COPY } from "@/config/events/christmas.copy";
import { HUD_GLYPH_COLORS } from "@/config/look.config";
import { bandFocusDepth } from "@/core/camera/treeRig";
import type { TreeTravel } from "@/core/camera/treeTravel";
import type { MyCreationsVault } from "@/services/auth/myCreationsVault";
import { useWorldStore } from "@/store/useWorldStore";
import { describeBandGauge } from "./bandGaugeModel";
import { railDepth, railFrame, railKeyDepth, railShare, TREE_ART_BOX, TREE_RAIL_SLOP_PX, treeArtTiers } from "./treeRailModel";
import { useOwnedBands } from "./useOwnedBands";

/**
 * DRAFT layout values (owner reviews from the MFW-174 screenshots). The height is what the navigator's slot (at most half the screen) has
 * left beside the two buttons, their gaps and its padding, and never more than the gauge had: the guiding star
 * flies past below. Nothing animates, so reduced motion needs no branch here.
 */
export const TREE_RAIL_CLASSES = Object.freeze({
  root: "relative h-[clamp(4rem,calc(50dvh-7.5rem),12rem)] w-11 shrink-0 cursor-grab touch-none select-none rounded-field active:cursor-grabbing aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
  tree: "pointer-events-none absolute inset-x-0 top-2 bottom-0 h-[calc(100%-0.5rem)] w-full",
  star: "pointer-events-none absolute -top-1.5 left-1/2 size-5 -translate-x-1/2",
  mark: "pointer-events-none absolute left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-paper",
  frame: "pointer-events-none absolute inset-x-0 rounded-[0.5625rem] border-[3px] border-clay bg-sky-gold/25",
});

const COLORS = HUD_GLYPH_COLORS.tree;
/** CSS percent, two decimals. */
const pct = (share: number) => `${Math.round(share * 10_000) / 100}%`;

/** One pointer on the rail, from its press. */
interface RailPress {
  readonly pointerId: number;
  readonly y: number;
  /** The camera's depth minus the finger's: a press on the frame moves it from there; elsewhere (0) the frame comes to the finger. */
  readonly offset: number;
  /** It moved: a drag, no longer a tap. */
  drags: boolean;
}

export interface TreeRailProps {
  readonly travel: TreeTravel;
  readonly locked: boolean;
  readonly vault?: Pick<MyCreationsVault, "list" | "subscribe">;
  readonly now?: () => number;
}

/**
 * MFW-174 (backlog 16.50): the gauge of the Christmas navigator as a small tree. The frame is what the camera shows; dragging it moves the
 * camera with the finger, a tap flies there, and the keys go band by band. The world is asked for a band only where the camera stays
 * (`travel.release`). The frame and the value follow the camera without a React render (`travel.subscribe`).
 */
export function TreeRail({ travel, locked, vault, now }: TreeRailProps): ReactElement | null {
  const zoneCount = useWorldStore((s) => s.zoneCount);
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const owned = useOwnedBands(vault, now);
  const model = useMemo(() => describeBandGauge(zoneCount, currentZoneId, owned), [zoneCount, currentZoneId, owned]);
  const railRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<RailPress | null>(null);
  const { metrics, view } = travel;
  const n = model?.bandCount ?? 0;
  const tiers = useMemo(() => treeArtTiers(n), [n]);

  const valueText = useCallback(
    (band: number) => {
      const value = COPY.value(band, n);
      return model?.marks.some((m) => m.band === band) ? `${value} ${COPY.own}` : value;
    },
    [model, n],
  );

  const sync = useCallback(() => {
    const [rail, frameEl] = [railRef.current, frameRef.current];
    if (!rail || !frameEl) return;
    const frame = railFrame(metrics, n, view);
    if (frame) {
      frameEl.style.top = pct(frame.top);
      frameEl.style.height = pct(frame.height);
    }
    const band = String(view.band);
    if (!Number.isFinite(view.band) || rail.dataset.band === band) return;
    rail.dataset.band = band;
    rail.setAttribute("aria-valuenow", band);
    rail.setAttribute("aria-valuetext", valueText(view.band));
  }, [metrics, view, n, valueText]);
  // After every render too: React writes the store's band, which is not the camera's while it is held.
  useLayoutEffect(sync);
  useLayoutEffect(() => travel.subscribe(sync), [travel, sync]);

  /** The camera stays where it is, and its band loads. */
  const letGo = useCallback(() => {
    pressRef.current = null;
    travel.release();
  }, [travel]);
  useEffect(() => {
    if (locked) letGo();
  }, [locked, letGo]);
  useEffect(() => letGo, [letGo]);

  if (model === null) return null;

  const shareAt = (clientY: number) => {
    const box = railRef.current!.getBoundingClientRect();
    return box.height > 0 ? (clientY - box.top) / box.height : Number.NaN;
  };

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (locked || pressRef.current !== null || event.button !== 0) return;
    const share = shareAt(event.clientY);
    const frame = railFrame(metrics, n, view);
    const onFrame = frame !== null && share >= frame.top && share <= frame.top + frame.height;
    pressRef.current = {
      pointerId: event.pointerId,
      y: event.clientY,
      offset: onFrame ? view.depth - railDepth(metrics, n, share) : 0,
      drags: false,
    };
    // The drag goes on outside the rail and always ends here.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const press = pressRef.current;
    if (press?.pointerId !== event.pointerId) return;
    press.drags ||= Math.abs(event.clientY - press.y) > TREE_RAIL_SLOP_PX;
    if (press.drags) travel.hold(railDepth(metrics, n, shareAt(event.clientY)) + press.offset, false);
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const press = pressRef.current;
    if (press?.pointerId !== event.pointerId) return;
    letGo();
    if (!press.drags) travel.flyTo(railDepth(metrics, n, shareAt(event.clientY)));
  }

  function onPointerLost(event: PointerEvent<HTMLDivElement>) {
    if (pressRef.current?.pointerId === event.pointerId) letGo();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (locked || event.altKey || event.ctrlKey || event.metaKey) return;
    const depth = railKeyDepth(event.key, metrics, n, travel.destination());
    if (depth === null) return;
    event.preventDefault();
    // Held while the key is down: a repeating key passes bands without asking for them.
    if (pressRef.current === null) travel.hold(depth, true);
  }

  function onKeyEnd() {
    if (pressRef.current === null) travel.release();
  }

  return (
    <div
      ref={railRef}
      role="slider"
      tabIndex={locked ? -1 : 0}
      aria-label={COPY.label}
      aria-orientation="vertical"
      aria-disabled={locked || undefined}
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={model.band}
      aria-valuetext={valueText(model.band)}
      data-testid="band-gauge"
      data-band={model.band}
      data-band-count={n}
      data-owned-bands={model.marks.map((m) => m.band).join(",")}
      className={TREE_RAIL_CLASSES.root}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerLost}
      onLostPointerCapture={onPointerLost}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyEnd}
      onBlur={onKeyEnd}
    >
      <svg aria-hidden="true" viewBox={`0 0 ${TREE_ART_BOX.width} ${TREE_ART_BOX.height}`} preserveAspectRatio="none" className={TREE_RAIL_CLASSES.tree}>
        {tiers.map((d) => (
          <path key={d} d={d} fill={COLORS.leaf} stroke="var(--color-paper)" strokeOpacity={0.45} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <svg aria-hidden="true" viewBox="0 0 24 24" className={TREE_RAIL_CLASSES.star}>
        <path d="M12 2l3 6.6 7 .8-5.2 4.8 1.4 7L12 17.7l-6.2 3.5 1.4-7L2 9.4l7-.8z" fill={COLORS.star} stroke={COLORS.trunk} strokeWidth={1.2} strokeLinejoin="round" />
      </svg>
      <div ref={frameRef} data-testid="band-gauge-thumb" className={TREE_RAIL_CLASSES.frame} />
      {model.marks.map((m) => (
        <div
          key={m.band}
          data-testid="band-gauge-mark"
          data-band={m.band}
          className={TREE_RAIL_CLASSES.mark}
          style={{ top: pct(railShare(metrics, n, bandFocusDepth(metrics, n, m.band))), backgroundColor: HUD_GLYPH_COLORS.ornament.body }}
        />
      ))}
    </div>
  );
}
