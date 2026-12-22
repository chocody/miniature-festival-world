"use client";

import { flushSync as flushScene } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CAMERA_PAN_REST_EPSILON } from "@/config/camera.config";
import { CHRISTMAS_TREE_RIG } from "@/config/events/christmas.scene.config";
import { freeSceneBox, type TreeViewState } from "@/core/camera/treeOverview";
import { bandAtDepth, bandFocusDepth, type TreeRigPose, type TreeRigState } from "@/core/camera/treeRig";
import { createTreeTravelView, reportTreeTravelView, type TreeTravelViewState } from "@/core/camera/treeTravel";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";

/** The step panel (StageLayout's OverlaySlot): the overview keeps clear of it, and what it covers is not visible. */
export const PANEL_SELECTOR = '[data-overlay-slot="panel"]';

const M = CHRISTMAS_TREE_BAND_METRICS;
/** A view-plane length is this share of the depth it covers. */
const VIEW_PER_DEPTH = Math.cos((CHRISTMAS_TREE_RIG.elevationDeg * Math.PI) / 180);

/** The pose the rig is at or flying to. */
export const destination = (rig: TreeRigState): TreeRigPose =>
  rig.phase === "FLIGHT" ? { yawRad: rig.targetYawRad, depth: rig.targetDepth } : { yawRad: rig.yawRad, depth: rig.depth };

export interface UseTreeTravelArgs {
  readonly sectionRef: RefObject<HTMLElement | null>;
  /** The visitor may travel (the shared world with a known band). */
  readonly active: boolean;
  readonly rig: TreeRigState;
  readonly view: TreeViewState;
  readonly bandCountRef: RefObject<number>;
  /** The store's band: the middle of the streamed window. */
  readonly bandRef: RefObject<number>;
  /** The overview is open: it draws its own bands. */
  readonly openRef: RefObject<boolean>;
}

export interface TreeTravelTracking {
  /** The rail holds the camera: the store keeps its band until it lets go, so no passed band is requested. */
  readonly heldRef: RefObject<boolean>;
  /** What the rail shows, and who listens. */
  readonly state: TreeTravelViewState;
  /** The band to draw the tree around while the streamed window is somewhere else; null when that window is under the camera. */
  readonly passingBand: number | null;
  /** Tells the rail what is visible. Allocation-free. */
  readonly report: () => void;
  /** Draws the tree under the camera, in the frame that shows it. Never call it from an effect. */
  readonly drawUnderCamera: () => void;
}

/**
 * MFW-174: follows the tree camera for the rail of the navigator. While the rail holds the camera, and on a flight past
 * several bands (the rail, Find My), only the destination is streamed; the tiers under the camera are drawn
 * without their ornaments, so the tree is never missing.
 */
export function useTreeTravel({ sectionRef, active, rig, view, bandCountRef, bandRef, openRef }: UseTreeTravelArgs): TreeTravelTracking {
  const heldRef = useRef(false);
  const [state] = useState(createTreeTravelView);
  /** CSS px from the middle of the scene to the upper and lower edge of its free part. */
  const freeRef = useRef({ above: 0, below: 0 });
  const [passingBand, setPassingBand] = useState<number | null>(null);
  const passingRef = useRef<number | null>(null);

  const report = useCallback(() => {
    const pxPerDepth = view.zoom * VIEW_PER_DEPTH;
    const { above, below } = freeRef.current;
    const band = heldRef.current
      ? bandAtDepth(M, bandCountRef.current, rig.phase === "FLIGHT" ? rig.targetDepth : rig.depth)
      : bandRef.current;
    reportTreeTravelView(state, rig.depth, rig.depth - above / pxPerDepth, rig.depth + below / pxPerDepth, band);
  }, [state, rig, view, bandCountRef, bandRef]);

  const drawUnderCamera = useCallback(() => {
    const n = bandCountRef.current;
    const band = bandRef.current;
    const at = bandAtDepth(M, n, rig.depth);
    // The streamed window reaches far enough for a step from the next band's middle; the rail may stop anywhere.
    const near =
      at === band ||
      (!heldRef.current &&
        Math.abs(at - band) === 1 &&
        Math.abs(rig.depth - bandFocusDepth(M, n, band)) <= Math.abs(bandFocusDepth(M, n, at) - bandFocusDepth(M, n, band)) + CAMERA_PAN_REST_EPSILON);
    const next = openRef.current || near ? null : at;
    if (next === passingRef.current) return;
    passingRef.current = next;
    // Both React roots now: a fast drag passes more bands in one frame than the drawn window holds.
    flushScene(() => flushSync(() => setPassingBand(next)));
  }, [rig, bandCountRef, bandRef, openRef]);

  // The visible part of the scene: above the bottom sheet, or the whole height beside a side panel.
  useEffect(() => {
    const el = sectionRef.current;
    if (!active || !el) return;
    const panel = document.querySelector(PANEL_SELECTOR);
    const measure = () => {
      const scene = el.getBoundingClientRect();
      const free = freeSceneBox(scene, panel?.getBoundingClientRect() ?? null);
      const middle = (scene.top + scene.bottom) / 2;
      freeRef.current.above = middle - free.top;
      freeRef.current.below = free.bottom - middle;
      report();
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (panel) observer.observe(panel);
    return () => observer.disconnect();
  }, [active, sectionRef, report]);

  return { heldRef, state, passingBand, report, drawUnderCamera };
}
