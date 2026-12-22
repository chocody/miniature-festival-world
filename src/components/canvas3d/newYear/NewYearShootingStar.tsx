"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import { Group, Vector3, type OrthographicCamera } from "three";
import {
  NEW_YEAR_SHOOTING_STAR_FLOOR_Y,
  NEW_YEAR_SHOOTING_STAR_MOTION,
  NEW_YEAR_SHOOTING_STAR_PATH,
  NEW_YEAR_SHOOTING_STAR_TAP,
  NEW_YEAR_SHOOTING_STAR_TIMING,
} from "@/config/events/newYear.shootingStar.config";
import { SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { createObjectPool } from "@/core/effects/objectPool";
import { catchShootingStar, clearShootingStar, createShootingStar, dismissShootingStar, startShootingStar, stepShootingStar, tapsShootingStar } from "@/core/effects/shootingStar";
import { planShootingStarPath, type ShootingStarObstacle } from "@/core/effects/shootingStarPath";
import {
  createShootingStarSchedule,
  setShootingStarGate,
  shootingStarDue,
  shootingStarSkipped,
  shootingStarStarted,
} from "@/core/effects/shootingStarSchedule";
import { useDeviceStore } from "@/store/useDeviceStore";
import { createShootingStarMesh, writeShootingStar } from "./shootingStarMesh";

/*
 * MFW-176 (backlog 17.36): now and then a shooting star crosses the free part of the sky; a tap on it opens someone's public wish. This
 * side draws it, waits for the next one with a timer (no frames in between) and tells a tap. What the tap opens, and when a star may
 * come at all, is FlowRoot's (useShootingStarWish): nothing is looked for before the tap. No useFrame: the tick rides SkyCameraRig's frame.
 */

/** Scene prop (FlowRoot builds it), only in WORLD_EXPLORE. */
export interface NewYearShootingStarProps {
  /** isShootingStarAllowed. False: a star on its way goes, and none comes. */
  readonly allowed: boolean;
  /** The tapped star's wish is still being looked for: it waits where it was caught. */
  readonly waiting: boolean;
  readonly onTapped: () => void;
  /** What lies over the sky, in client px. Read when a star sets off. */
  readonly readObstacles: () => readonly ShootingStarObstacle[];
}

export interface NewYearShootingStarHandle {
  /** Is there a star to tap at this client point? */
  readonly hits: (clientX: number, clientY: number) => boolean;
  /** The star was tapped. */
  readonly tap: () => void;
}

/** One frame; true while the star needs another. */
export type NewYearShootingStarTick = () => boolean;

interface NewYearShootingStarSceneProps {
  readonly star: NewYearShootingStarProps | undefined;
  /** Stable: the camera flies or stands zoomed in on a star. */
  readonly isCameraBusy: () => boolean;
  readonly getCamera: () => OrthographicCamera | null;
  readonly sectionRef: RefObject<HTMLElement | null>;
  readonly handleRef: RefObject<NewYearShootingStarHandle | null>;
  readonly tickRef: RefObject<NewYearShootingStarTick | null>;
}

const TIMING = NEW_YEAR_SHOOTING_STAR_TIMING;
const MOTION = NEW_YEAR_SHOOTING_STAR_MOTION;
const now = () => Date.now();
const random = () => Math.random();
const scratch = new Vector3();

/** Where the hills begin on the screen (px from the top), or the bottom of the view higher up in the sky. */
function skyFloorPx(camera: OrthographicCamera, height: number): number {
  camera.updateMatrixWorld();
  scratch.set(camera.position.x, NEW_YEAR_SHOOTING_STAR_FLOOR_Y, SKY_PLANE_Z).project(camera);
  return Math.min(height, ((1 - scratch.y) / 2) * height);
}

export function NewYearShootingStar({ star, isCameraBusy, getCamera, sectionRef, handleRef, tickRef }: NewYearShootingStarSceneProps): JSX.Element {
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const invalidate = useThree((s) => s.invalidate);
  const assets = useMemo(() => createShootingStarMesh(qualityTier), [qualityTier]);
  useEffect(() => () => assets.dispose(), [assets]);
  const [pool] = useState(() => createObjectPool(1, createShootingStar)); // one star at a time, never a new one (invariant E)
  const [schedule] = useState(createShootingStarSchedule);
  const starRef = useRef(star);
  const [root] = useState(() => new Group());
  const allowed = star?.allowed ?? false;
  const waiting = star?.waiting ?? false;
  useLayoutEffect(() => {
    starRef.current = star;
    invalidate(); // `waiting` ended: a caught star may go
  }, [star, waiting, invalidate]);

  useLayoutEffect(() => {
    const entry = pool.entryAt(0);
    const s = entry.state;
    const show = () => {
      // In the scene only while it is drawn.
      if (!assets.mesh.visible) root.remove(assets.mesh);
      else if (assets.mesh.parent === null) root.add(assets.mesh);
      const el = sectionRef.current;
      if (el && el.dataset.shootingStar !== s.phase) el.dataset.shootingStar = s.phase; // e2e hook
    };
    show();
    tickRef.current = () => {
      if (!entry.active) return false;
      const el = sectionRef.current;
      if (s.phase === "crossing" && isCameraBusy()) dismissShootingStar(s, now()); // Find My
      const more = stepShootingStar(s, now(), starRef.current?.waiting ?? false, MOTION);
      if (s.phase === "idle") pool.release(entry);
      writeShootingStar(assets, s, el?.clientWidth ?? 0, el?.clientHeight ?? 0);
      show();
      return more;
    };
    handleRef.current = {
      hits(clientX, clientY) {
        const rect = sectionRef.current?.getBoundingClientRect();
        return (
          entry.active &&
          rect !== undefined &&
          tapsShootingStar(s, now(), clientX - rect.left, clientY - rect.top, NEW_YEAR_SHOOTING_STAR_TAP, MOTION)
        );
      },
      tap() {
        if (!starRef.current?.allowed) return; // the final minute began under the finger
        catchShootingStar(s, now());
        invalidate();
        starRef.current.onTapped();
      },
    };
    return () => {
      tickRef.current = null;
      handleRef.current = null;
      root.remove(assets.mesh);
      pool.releaseAll();
    };
  }, [root, pool, assets, isCameraBusy, sectionRef, handleRef, tickRef, invalidate]);

  // The gate and the timer. A hidden tab closes the gate too, so it saves no star up.
  useEffect(() => {
    if (!allowed) return;
    const entry = pool.entryAt(0);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const setOff = (): boolean => {
      const el = sectionRef.current;
      const camera = getCamera();
      if (el === null || camera === null || entry.active || isCameraBusy()) return false;
      const rect = el.getBoundingClientRect();
      const obstacles = (starRef.current?.readObstacles() ?? []).map((o) => ({
        left: o.left - rect.left,
        right: o.right - rect.left,
        top: o.top - rect.top,
        bottom: o.bottom - rect.top,
        soft: o.soft,
      }));
      const { path } = entry.state;
      if (!planShootingStarPath(path, rect.width, skyFloorPx(camera, rect.height), obstacles, NEW_YEAR_SHOOTING_STAR_PATH, random)) return false;
      pool.acquire(now());
      startShootingStar(entry.state, now());
      el.dataset.shootingStar = entry.state.phase;
      el.dataset.shootingStarPath = [path.x0, path.y0, path.dx, path.dy, path.bow, entry.state.sinceMs].map(Math.round).join(" "); // e2e hook
      invalidate();
      return true;
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (shootingStarDue(schedule, now(), random, TIMING) === "start") {
          if (setOff()) shootingStarStarted(schedule, now(), random, TIMING);
          else shootingStarSkipped(schedule, now(), TIMING);
        }
        wait();
      }, Math.max(0, schedule.dueAtMs - now()));
    };
    const close = () => {
      clearTimeout(timer);
      setShootingStarGate(schedule, false, now(), random, TIMING);
      if (!entry.active || entry.state.phase === "caught") return; // a caught star goes when its wish is found
      if (useDeviceStore.getState().reducedMotion) clearShootingStar(entry.state);
      else dismissShootingStar(entry.state, now());
      invalidate();
    };
    const follow = () => {
      if (document.hidden) {
        close();
        return;
      }
      setShootingStarGate(schedule, true, now(), random, TIMING);
      wait();
    };
    follow();
    document.addEventListener("visibilitychange", follow);
    return () => {
      document.removeEventListener("visibilitychange", follow);
      close();
    };
  }, [allowed, pool, schedule, getCamera, isCameraBusy, sectionRef, invalidate]);

  return <primitive object={root} />;
}
