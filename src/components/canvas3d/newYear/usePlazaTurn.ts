"use client";

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Vector3, type Camera, type Group } from "three";
import { NEW_YEAR_PLAZA_TURN, NEW_YEAR_PLAZA_TURN_GROUND } from "@/config/events/newYear.camera.config";
import {
  applyPlazaTurnDrag,
  createPlazaTurnState,
  endPlazaTurnDrag,
  plazaTurnRotationY,
  rayStartsPlazaTurn,
  stepPlazaTurn,
} from "@/core/camera/plazaTurn";
import type { TreeRigState } from "@/core/camera/treeRig";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";

export interface UsePlazaTurnArgs {
  readonly mode: InteractionMode | null;
  /** Stable: the scene camera (null before the canvas is created). */
  readonly getCamera: () => Camera | null;
  /** Stable: CSS px per world unit of the current framing. */
  readonly getZoom: () => number;
  /** Stable: asks the demand-mode canvas for a frame. */
  readonly requestFrame: () => void;
  /** The element the canvas fills (client px → NDC). */
  readonly sectionRef: RefObject<HTMLElement | null>;
}

export interface PlazaTurnControls {
  /** The group the turn rotates (attached by NewYearEnvironment). */
  readonly groupRef: RefObject<Group | null>;
  readonly getTurn: () => TreeRigState;
  /** Stable: a pointer went down at client (x, y); a later pan turns the plaza when it starts on the plaza ground. */
  readonly pointerDown: (clientX: number, clientY: number) => void;
  /**
   * Stable: takes the horizontal part of a pan that started on the plaza. True = the action belongs to the turn (the caller passes
   * only its vertical part to the sky camera).
   */
  readonly onAction: (action: InteractionAction) => boolean;
  /** Stable: steps the coast and writes the group's rotation; true while it still turns (the frame asks for another). No allocation. */
  readonly tick: () => boolean;
}

/** Module scratch (never escapes): the down-point ray. */
const rayOrigin = new Vector3();
const rayDirection = new Vector3();

/** True when the client point's view ray meets the visible plaza ground (rayStartsPlazaTurn). */
function startsOnPlaza(camera: Camera, section: HTMLElement, clientX: number, clientY: number): boolean {
  const rect = section.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return false;
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  rayOrigin.set(ndcX, ndcY, -1).unproject(camera);
  camera.getWorldDirection(rayDirection);
  return rayStartsPlazaTurn(
    rayOrigin.x,
    rayOrigin.y,
    rayOrigin.z,
    rayDirection.x,
    rayDirection.y,
    rayDirection.z,
    NEW_YEAR_PLAZA_TURN_GROUND,
  );
}

/**
 * MFW-167: the New Year plaza turntable outside the canvas. A pan that starts on the plaza ground in WORLD_EXPLORE turns the plaza
 * group about the plaza centre (the Christmas orbit's drag and coast, plazaTurn.ts); a pan that starts in the sky never does. The
 * stars are not in the group (their coordinates never move). Reduced motion: the release never coasts.
 */
export function usePlazaTurn({ mode, getCamera, getZoom, requestFrame, sectionRef }: UsePlazaTurnArgs): PlazaTurnControls {
  const [turn] = useState(createPlazaTurnState);
  const getTurn = useCallback(() => turn, [turn]);
  const groupRef = useRef<Group | null>(null);
  /** The current pan started on the plaza. */
  const turningRef = useRef(false);
  /** performance.now() of the last coast step (NaN: the next step starts the clock). */
  const lastStepRef = useRef(Number.NaN);
  /** The group and rotation last written (the tick never reads group.rotation; a re-created canvas gets a new group). */
  const appliedRef = useRef<{ group: Group | null; rotationY: number }>({
    group: null,
    rotationY: 0,
  });
  const exploringRef = useRef(mode === "WORLD_EXPLORE");
  useLayoutEffect(() => {
    exploringRef.current = mode === "WORLD_EXPLORE";
  }, [mode]);

  const pointerDown = useCallback(
    (clientX: number, clientY: number) => {
      const camera = getCamera();
      const section = sectionRef.current;
      turningRef.current = exploringRef.current && camera !== null && section !== null && startsOnPlaza(camera, section, clientX, clientY);
    },
    [getCamera, sectionRef],
  );

  const onAction = useCallback(
    (action: InteractionAction): boolean => {
      if (!turningRef.current) return false;
      if (action.type === "PAN_RIVER") {
        applyPlazaTurnDrag(turn, action.deltaX, getZoom(), action.time, NEW_YEAR_PLAZA_TURN);
        requestFrame();
        return true;
      }
      if (action.type === "PAN_END") {
        turningRef.current = false;
        endPlazaTurnDrag(turn, action.time, useDeviceStore.getState().reducedMotion);
        lastStepRef.current = Number.NaN;
        requestFrame();
        return true;
      }
      return false;
    },
    [turn, getZoom, requestFrame],
  );

  const tick = useCallback((): boolean => {
    let moving = false;
    if (turn.phase === "COAST") {
      const now = performance.now();
      const last = lastStepRef.current;
      moving = stepPlazaTurn(turn, Number.isFinite(last) ? now - last : 0, NEW_YEAR_PLAZA_TURN);
      lastStepRef.current = moving ? now : Number.NaN;
    }
    const group = groupRef.current;
    const rotationY = plazaTurnRotationY(turn);
    const applied = appliedRef.current;
    if (group !== applied.group) {
      // A new group (a re-created canvas) starts unturned.
      applied.group = group;
      applied.rotationY = 0;
    }
    if (group && rotationY !== applied.rotationY) {
      group.rotation.y = rotationY;
      applied.rotationY = rotationY;
    }
    return moving;
  }, [turn]);

  return { groupRef, getTurn, pointerDown, onAction, tick };
}
