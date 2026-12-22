import { NEW_YEAR_FIND_MY_VIEW } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import {
  beginSkyPanFlight,
  beginSkyZoom,
  cutSkyPanFlight,
  isSkyZoomMoving,
  skyFindMyPose,
  type SkyPanFlightState,
  type SkyZoomState,
} from "@/core/camera/skyFindMy";
import { beginSkyFlight } from "@/core/camera/skyRig";
import { cutTreeRise, type TreeRiseState } from "@/core/camera/treeGrowth";
import { cutTreeRigTo, type TreeRigState } from "@/core/camera/treeRig";
import type { SkyStarPlacement } from "@/core/world/skyStars";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";

/** The flight to a star and the zoom on it: Find My (MFW-144, MFW-178) and the shooting star (MFW-176) share it. */

export interface SkyStarFlightCamera {
  readonly getRig: () => TreeRigState;
  readonly getFlight: () => TreeRiseState;
  readonly getPanFlight: () => SkyPanFlightState;
  readonly getSkyZoom: () => SkyZoomState;
  /** Asks the demand-mode canvas for a frame. */
  readonly requestFrame: () => void;
}

/** Sets off to the star (reduced motion: a cut). The pose is derived from its stored coord (A, B). */
export function flyToSkyStar(
  { getRig, getFlight, getPanFlight, getSkyZoom, requestFrame }: SkyStarFlightCamera,
  zoneCount: number,
  star: Pick<SkyStarPlacement, "zoneId" | "coord" | "size">,
): void {
  const pose = skyFindMyPose(NEW_YEAR_SKY_RIG_METRICS, NEW_YEAR_SKY, zoneCount, star.zoneId, star.coord);
  const rig = getRig();
  const flight = getFlight();
  const pan = getPanFlight();
  const { reducedMotion } = useDeviceStore.getState();
  if (reducedMotion) {
    cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: pose.depth });
    cutTreeRise(flight);
    cutSkyPanFlight(rig, pan, pose.panX);
  } else {
    beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: pose.depth });
    beginSkyPanFlight(rig, pan, pose.panX);
  }
  beginSkyZoom(getSkyZoom(), NEW_YEAR_FIND_MY_VIEW.zoom / star.size, reducedMotion);
  requestFrame();
}

/** True while the camera is on its way to the star: the rig in FLIGHT, the pan flight or the zoom in. */
export function isSkyStarFlightRunning({ getRig, getPanFlight, getSkyZoom }: SkyStarFlightCamera): boolean {
  const zoom = getSkyZoom();
  return getRig().phase === "FLIGHT" || getPanFlight().active || (zoom.held && isSkyZoomMoving(zoom));
}
