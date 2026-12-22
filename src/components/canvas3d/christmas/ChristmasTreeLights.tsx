"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import type { Camera } from "three";
import { CHRISTMAS_TREE_LIGHT_WAVE } from "@/config/events/christmas.lights.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { LightPresetId } from "@/config/look.config";
import { CHRISTMAS_OVERVIEW_TIERS, CHRISTMAS_TREE_LIGHT_TIERS } from "@/config/performance.config";
import { cancelTreeLightWave, createTreeLightWave, startTreeLightWave, stepTreeLightWave } from "@/core/effects/treeLightWave";
import type { GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { useDeviceStore } from "@/store/useDeviceStore";
import {
  applyChristmasTreeLightPreset,
  applyChristmasTreeLights,
  createChristmasTreeLightAssets,
  setChristmasTreeLightsFar,
  visibleTreeLightRange,
  writeTreeLightBoost,
  type VisibleLightRange,
} from "./christmasTreeLightMeshes";

/*
 * MFW-169: fairy lights on every mounted tier; a child of the tree's rise group, so they rise with it. No useFrame: the
 * wave's tick rides TreeCameraRig's frame and asks for frames only while a wave runs. Steady lights never redraw.
 */

export interface ChristmasTreeLightsHandle {
  /** A tap on the tree body: one wave up the visible tree (ignored while one runs). */
  startWave(): void;
  /** MFW-173: the overview's lights (no wire, bulbs on the plain bands) or the ordinary ones. Called per frame. */
  setFar(far: boolean): void;
}

/** One frame of the wave: performance.now() → true while it runs (the rig asks for another frame). */
export type TreeLightFrameTick = (nowMs: number) => boolean;

export interface ChristmasTreeLightsProps {
  readonly layout: GrowingTreeLayout;
  readonly lightPreset: LightPresetId;
  readonly getCamera: () => Camera | null;
  readonly handleRef: RefObject<ChristmasTreeLightsHandle | null>;
  readonly tickRef: RefObject<TreeLightFrameTick | null>;
  /** The scene section: data-tree-light-wave ("running" / "idle") and data-tree-light-waves (a count). */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

export function ChristmasTreeLights({ layout, lightPreset, getCamera, handleRef, tickRef, sectionRef }: ChristmasTreeLightsProps): JSX.Element {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const invalidate = useThree((s) => s.invalidate);
  const density = CHRISTMAS_TREE_LIGHT_TIERS[qualityTier];
  const assets = useMemo(() => createChristmasTreeLightAssets(CHRISTMAS_TREE, density), [density]);
  useEffect(() => () => assets.dispose(), [assets]);
  const [wave] = useState(createTreeLightWave);
  const farRef = useRef(false);
  const [range] = useState<VisibleLightRange>(() => ({ low: 0, high: 0 }));

  useLayoutEffect(() => {
    applyChristmasTreeLights(assets, CHRISTMAS_TREE, layout, CHRISTMAS_OVERVIEW_TIERS[qualityTier].plainBulbStep);
    setChristmasTreeLightsFar(assets, farRef.current);
    writeTreeLightBoost(assets, wave);
    invalidate();
  }, [assets, layout, qualityTier, wave, invalidate]);

  useLayoutEffect(() => {
    applyChristmasTreeLightPreset(assets, lightPreset);
    invalidate();
  }, [assets, lightPreset, invalidate]);

  useLayoutEffect(() => {
    const showIdle = () => {
      if (sectionRef.current) sectionRef.current.dataset.treeLightWave = "idle";
    };
    handleRef.current = {
      startWave() {
        const camera = getCamera();
        if (camera === null || !visibleTreeLightRange(assets, camera, range)) return;
        if (!startTreeLightWave(wave, range.low, range.high, reducedMotion, CHRISTMAS_TREE_LIGHT_WAVE)) return;
        const section = sectionRef.current;
        if (section) {
          section.dataset.treeLightWave = "running";
          section.dataset.treeLightWaves = String(Number(section.dataset.treeLightWaves ?? 0) + 1);
        }
        invalidate();
      },
      setFar(far) {
        farRef.current = far;
        if (setChristmasTreeLightsFar(assets, far)) writeTreeLightBoost(assets, wave);
      },
    };
    tickRef.current = (nowMs) => {
      if (wave.kind === "idle") return false;
      const running = stepTreeLightWave(wave, nowMs, CHRISTMAS_TREE_LIGHT_WAVE);
      writeTreeLightBoost(assets, wave);
      if (!running) showIdle();
      return running;
    };
    return () => {
      handleRef.current = null;
      tickRef.current = null;
      // A tier or motion change ends the wave.
      if (wave.kind === "idle") return;
      cancelTreeLightWave(wave);
      writeTreeLightBoost(assets, wave);
      showIdle();
      invalidate();
    };
  }, [assets, wave, range, reducedMotion, getCamera, handleRef, tickRef, sectionRef, invalidate]);

  return (
    <>
      <primitive object={assets.wire} />
      <primitive object={assets.bulbs} />
    </>
  );
}
