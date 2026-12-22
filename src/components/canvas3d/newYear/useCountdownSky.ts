import { useCallback, useLayoutEffect, useRef } from "react";
import type { Camera, OrthographicCamera } from "three";
import type { CountdownPhase } from "@/core/events/countdown";
import type { InteractionMode } from "@/core/interaction";
import { NEW_YEAR_PLAZA_CAMERA_Y, NEW_YEAR_SHELL_POSE, newYearCountdownShift } from "./newYearCamera";

/** The layer the countdown digits hang in (NewYearCountdown), and the phase of the clock they show. */
export interface CountdownSkyProps {
  /** Stable. */
  readonly getLayer: () => HTMLElement | null;
  readonly phase: CountdownPhase | null;
}

export interface UseCountdownSkyArgs {
  readonly countdown: CountdownSkyProps | undefined;
  readonly mode: InteractionMode | null;
  readonly zone: number;
  readonly zoneCount: number;
  /** Stable. */
  readonly getCamera: () => OrthographicCamera | null;
  /** Stable: the zoom of the normal view, without the Find My zoom. */
  readonly getFramedZoom: () => number;
}

/** Stable: called by SkyCameraRig after it has placed the camera; `topY` is the top of the sky. */
export type FollowCountdownSky = (camera: Camera, topY: number) => void;

/** The midnight moments that appear where the visitor looks. The greeting stays where midnight put it. */
const momentOf = (phase: CountdownPhase | null) =>
  phase === "final_minute" ? "final" : phase === "show" || phase === "greeting" ? "midnight" : null;

/**
 * MFW-179 (17-39): the countdown digits are part of the sky. In WORLD_EXPLORE every camera frame moves their layer as far as the sky
 * moved (a direct DOM write, only when something changed). Their place is the one they have in the plaza view; the final minute and
 * midnight take the view the visitor has at that moment instead, so nobody misses them. In the other modes, where the sky cannot be
 * dragged, the layer is not moved.
 */
export function useCountdownSky({ countdown, mode, zone, zoneCount, getCamera, getFramedZoom }: UseCountdownSkyArgs): FollowCountdownSky {
  const getLayer = countdown?.getLayer;
  const exploring = mode === "WORLD_EXPLORE";
  const moment = momentOf(countdown?.phase ?? null);
  /** Where the digits hang: the camera x and y that show them in their place. `fromTop`: y counts from the top of the sky, which a new zone raises. */
  const home = useRef({ x: 0, y: 0, fromTop: false });
  const topYRef = useRef(0);
  const applied = useRef("");
  const exploringRef = useRef(exploring);
  const higherUp = zone < zoneCount;
  const higherUpRef = useRef(higherUp);

  const write = useCallback(
    (transform: string) => {
      const layer = getLayer?.();
      if (!layer || applied.current === transform) return;
      applied.current = transform;
      layer.style.transform = transform;
    },
    [getLayer],
  );

  const follow = useCallback<FollowCountdownSky>(
    (camera, topY) => {
      topYRef.current = topY;
      if (!exploringRef.current) return;
      const { x, y, fromTop } = home.current;
      write(newYearCountdownShift(camera as OrthographicCamera, x, fromTop ? topY + y : y, getFramedZoom()));
    },
    [write, getFramedZoom],
  );

  useLayoutEffect(() => {
    higherUpRef.current = higherUp;
  }, [higherUp]);

  // The veil behind the digits copies the sky at their place (NewYearCountdown): plain zenith above the newest zone.
  const setVeil = useCallback(
    (zenith: boolean) => {
      const layer = getLayer?.();
      if (layer) layer.dataset.countdownSky = zenith ? "zenith" : "horizon";
    },
    [getLayer],
  );

  useLayoutEffect(() => {
    exploringRef.current = exploring;
    const camera = getCamera();
    if (!exploring) return write("");
    const here = moment !== null && camera !== null;
    const fromTop = here && higherUpRef.current;
    home.current = here
      ? { x: camera.position.x, y: camera.position.y - (fromTop ? topYRef.current : 0), fromTop }
      : { x: NEW_YEAR_SHELL_POSE.target[0], y: NEW_YEAR_PLAZA_CAMERA_Y, fromTop };
    setVeil(fromTop);
    if (camera !== null) follow(camera, topYRef.current);
  }, [exploring, moment, getCamera, write, follow, setVeil]);

  // Not anchored: the digits lie over the open zone.
  useLayoutEffect(() => {
    if (!exploring) setVeil(higherUp);
  }, [exploring, higherUp, setVeil]);

  useLayoutEffect(() => () => write(""), [write]);

  return follow;
}
