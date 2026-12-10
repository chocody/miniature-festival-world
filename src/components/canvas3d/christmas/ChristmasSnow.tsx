"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useState, type JSX, type RefObject } from "react";
import { CHRISTMAS_SNOWFALL } from "@/config/events/christmas.snow.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { LightPresetId } from "@/config/look.config";
import type { InteractionMode } from "@/core/interaction";
import { prepareSnowFlakeAnchors, resolveSnowfallSettings } from "@/core/world/snowfall";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useIdleRedraw } from "../idleRedraw";
import {
  applyChristmasSnowLook,
  createChristmasSnowAssets,
  createSnowWriteScratch,
  setChristmasSnowVisible,
  writeSnowInstances,
} from "./christmasSnowMeshes";

/*
 * MFW-123 (backlog story 37 of L16): gentle snow over the plaza, built from the AmbientLife mote pieces. No useFrame: the tick rides
 * TreeCameraRig's frame (always returns false) and the canvas's one idle-redraw ticker paces the fall (as the river's motes, MFW-50).
 */

/** One frame of the snowfall: performance.now() → always false (the idle-redraw ticker paces it; it never asks for frames). */
export type SnowFrameTick = (nowMs: number) => boolean;

export interface ChristmasSnowProps {
  readonly mode: InteractionMode | null;
  /** layout.baseMounted: the plaza is in the mounted window (same gate as ChristmasVillage). */
  readonly visible: boolean;
  readonly lightPreset: LightPresetId;
  /** Registered on mount (null on unmount); TreeCameraRig's one useFrame calls it through onRigFrame. */
  readonly tickRef: RefObject<SnowFrameTick | null>;
  /** The scene section: this component writes data-snowfall on it. */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

/** Modes whose view shows the plaza, so the snowfall's idle redraw paces the fall there (MFW-157: hang mode as well). */
export function snowRedrawMode(mode: InteractionMode | null): boolean {
  return mode === "WORLD_EXPLORE" || mode === "RITUAL_RELEASE";
}

export function ChristmasSnow({ mode, visible, lightPreset, tickRef, sectionRef }: ChristmasSnowProps): JSX.Element | null {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const invalidate = useThree((st) => st.invalidate);
  const s = useMemo(() => resolveSnowfallSettings(qualityTier, reducedMotion), [qualityTier, reducedMotion]);

  // A tier change (which changes the count) disposes the old assets and creates new ones; a preset change only recolours.
  const assets = useMemo(() => createChristmasSnowAssets(s.flakeCount, "NIGHT"), [s.flakeCount]);
  useEffect(() => () => assets?.dispose(), [assets]);
  const anchors = useMemo(() => prepareSnowFlakeAnchors(s.flakeCount, CHRISTMAS_SNOWFALL), [s.flakeCount]);
  const [scratch] = useState(createSnowWriteScratch);
  const groundY = CHRISTMAS_TREE.groundY;

  useLayoutEffect(() => {
    if (!assets) return;
    applyChristmasSnowLook(assets.material, lightPreset);
    invalidate();
  }, [assets, lightPreset, invalidate]);

  useLayoutEffect(() => {
    if (!assets) return;
    setChristmasSnowVisible(assets, visible);
    writeSnowInstances(assets.mesh, anchors, performance.now(), s.falling, groundY, CHRISTMAS_SNOWFALL, scratch);
    invalidate();
  }, [assets, anchors, s.falling, visible, groundY, scratch, invalidate]);

  useLayoutEffect(() => {
    tickRef.current = (nowMs) => {
      if (assets && s.falling && visible) writeSnowInstances(assets.mesh, anchors, nowMs, true, groundY, CHRISTMAS_SNOWFALL, scratch);
      return false;
    };
    return () => {
      tickRef.current = null;
    };
  }, [assets, anchors, s.falling, visible, groundY, scratch, tickRef]);

  // MFW-157: the plaza is on screen in hang mode too, so the snow keeps falling there (it froze between drags); none in CUSTOMIZE.
  useIdleRedraw(snowRedrawMode(mode) && visible && s.falling ? s.idleRedrawIntervalMs : null);

  const state = s.flakeCount === 0 ? "off" : s.falling ? "falling" : "static";
  // A passive effect: the section's ref is attached after this child's layout effects on the first commit.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    section.dataset.snowfall = state;
    return () => {
      delete section.dataset.snowfall;
    };
  }, [state, sectionRef]);

  return assets ? <primitive object={assets.mesh} /> : null;
}
