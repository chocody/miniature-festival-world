"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import type { OrthographicCamera } from "three";
import { CHRISTMAS_CAMERA_ELEVATION_DEG } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_GUIDING_STAR_PATH, CHRISTMAS_GUIDING_STAR_TRAIL } from "@/config/events/christmas.guidingStar.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { LightPresetId } from "@/config/look.config";
import { CHRISTMAS_GUIDING_STAR_TIERS } from "@/config/performance.config";
import type { TreeRiseState } from "@/core/camera/treeGrowth";
import { treeRigYawTo, treeTopY, type TreeRigState } from "@/core/camera/treeRig";
import type { NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import {
  cancelGuidingStar,
  createGuidingStar,
  startGuidingStar,
  stepGuidingStar,
  tickGuidingClock,
  type GuidingStarView,
} from "@/core/effects/guidingStar";
import { burstGuidingTrail, clearGuidingTrail, createGuidingTrail, stepGuidingTrail } from "@/core/effects/guidingTrail";
import { useDeviceStore } from "@/store/useDeviceStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import { applyGuidingStarPreset, createGuidingStarMesh, writeGuidingStar } from "./guidingStarMesh";

/*
 * MFW-170: a small star that leads the way to an ornament; Find My uses it, and it knows nothing about Find My. A child of the tree's
 * rise group. No useFrame: the tick rides TreeCameraRig's frame, after the camera pose, and asks for frames only while something shows.
 */

export interface ChristmasGuidingStarHandle {
  /**
   * Leads to the ornament on `target`; the caller starts the camera flight. A star on its way turns to the new target. `onArrive` runs
   * once, in the frame the star lands (reduced motion: in the next frame, with no star), and never after a cancel or a newer call.
   */
  leadTo(target: NormalizedCylindricalCoord, onArrive?: () => void): void;
  /** Removes the star and its trail at once. */
  cancel(): void;
  /** True from leadTo until it lands or is cancelled. */
  isLeading(): boolean;
}

/** One frame: (performance.now(), the camera flight is running) → true while something shows (the rig asks for another frame). */
export type GuidingStarFrameTick = (nowMs: number, flying: boolean) => boolean;

export interface ChristmasGuidingStarProps {
  /** False outside WORLD_EXPLORE: a running star goes at once and leadTo does nothing. */
  readonly enabled: boolean;
  readonly bandCount: number;
  readonly lightPreset: LightPresetId;
  readonly getRig: () => TreeRigState;
  readonly getRise: () => TreeRiseState;
  readonly getCamera: () => OrthographicCamera | null;
  readonly handleRef: RefObject<ChristmasGuidingStarHandle | null>;
  readonly tickRef: RefObject<GuidingStarFrameTick | null>;
  /** The scene section: data-guiding-star ("lead" / "idle") and data-guiding-star-landings (a count). */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

const PATH = CHRISTMAS_GUIDING_STAR_PATH;
const TRAIL = CHRISTMAS_GUIDING_STAR_TRAIL;
const HALF_TURN_DEG = 180;

function createMotion() {
  const view: GuidingStarView = {
    yawRad: 0,
    depth: 0,
    yawLeftRad: 0,
    elevationRad: (CHRISTMAS_CAMERA_ELEVATION_DEG * Math.PI) / HALF_TURN_DEG,
    halfWidth: 0,
    halfHeight: 0,
    flying: false,
  };
  return { star: createGuidingStar(), view };
}

export function ChristmasGuidingStar({
  enabled,
  bandCount,
  lightPreset,
  getRig,
  getRise,
  getCamera,
  handleRef,
  tickRef,
  sectionRef,
}: ChristmasGuidingStarProps): JSX.Element {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const invalidate = useThree((s) => s.invalidate);
  const { sparkles } = CHRISTMAS_GUIDING_STAR_TIERS[qualityTier];
  const assets = useMemo(() => createGuidingStarMesh(sparkles), [sparkles]);
  useEffect(() => () => assets.dispose(), [assets]);
  const trail = useMemo(() => createGuidingTrail(sparkles), [sparkles]);
  const [motion] = useState(createMotion); // outlives a tier change: the star flies on
  const onArriveRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    applyGuidingStarPreset(assets, lightPreset);
    invalidate();
  }, [assets, lightPreset, invalidate]);

  useLayoutEffect(() => {
    const { star, view } = motion;
    const show = (phase: "lead" | "idle") => {
      if (sectionRef.current) sectionRef.current.dataset.guidingStar = phase;
    };
    const arrive = () => {
      const onArrive = onArriveRef.current;
      onArriveRef.current = null;
      show("idle");
      onArrive?.();
    };
    const cancel = () => {
      onArriveRef.current = null;
      if (star.phase === "idle" && trail.pool.activeCount === 0) return;
      cancelGuidingStar(star);
      clearGuidingTrail(trail);
      writeGuidingStar(assets, star, trail);
      show("idle");
      invalidate();
    };
    handleRef.current = {
      leadTo(target, onArrive) {
        if (!enabled) return;
        if (star.phase === "idle" && trail.pool.activeCount === 0) clearGuidingTrail(trail);
        startGuidingStar(star, target, CHRISTMAS_TREE, PATH);
        onArriveRef.current = onArrive ?? null;
        show("lead");
        invalidate();
      },
      cancel,
      isLeading: () => star.phase === "lead",
    };
    tickRef.current = (nowMs, flying) => {
      if (star.phase === "idle" && trail.pool.activeCount === 0) return false;
      const camera = getCamera();
      if (reducedMotion || camera === null) {
        const leading = star.phase === "lead";
        cancelGuidingStar(star);
        clearGuidingTrail(trail);
        writeGuidingStar(assets, star, trail);
        if (leading) arrive();
        return false;
      }
      const rig = getRig();
      const rise = getRise();
      view.yawRad = rig.yawRad;
      // The camera rides a growing tree or stays behind; the star always rides it.
      view.depth = rig.depth + (rise.cameraRides ? 0 : rise.offset);
      view.yawLeftRad = treeRigYawTo(rig, star.targetAngleRad);
      view.halfWidth = (camera.right - camera.left) / (2 * camera.zoom);
      view.halfHeight = (camera.top - camera.bottom) / (2 * camera.zoom);
      view.flying = flying;
      const dtMs = tickGuidingClock(star, nowMs, PATH.frameCapMs);
      const event = stepGuidingStar(star, dtMs, view, CHRISTMAS_TREE, PATH);
      stepGuidingTrail(trail, star, dtMs, view, TRAIL);
      if (event === "landed") {
        burstGuidingTrail(trail, star, TRAIL);
        const section = sectionRef.current;
        if (section) section.dataset.guidingStarLandings = String(Number(section.dataset.guidingStarLandings ?? 0) + 1);
        arrive();
      }
      writeGuidingStar(assets, star, trail);
      return assets.mesh.visible || star.phase !== "idle";
    };
    if (!enabled) cancel();
    return () => {
      handleRef.current = null;
      tickRef.current = null;
    };
  }, [motion, assets, trail, enabled, reducedMotion, getRig, getRise, getCamera, handleRef, tickRef, sectionRef, invalidate]);

  // Unmount (leaving the world, a new canvas): nothing arrives any more.
  useEffect(() => {
    const section = sectionRef.current;
    return () => {
      onArriveRef.current = null;
      cancelGuidingStar(motion.star);
      if (section?.dataset.guidingStar) section.dataset.guidingStar = "idle";
    };
  }, [motion, sectionRef]);

  return <primitive object={assets.mesh} position-y={treeTopY(CHRISTMAS_TREE_BAND_METRICS, bandCount)} />;
}
