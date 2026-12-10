// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y, NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SHELL_VIEW } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { skyFindMyPose } from "./skyFindMy";
import { skyRigMetrics } from "./skyRig";
import { treeTopY } from "./treeRig";
import { getFramedCameraZoom } from "./viewportFraming";

/* MFW-144: at its Find My pose every star is on screen, clear of every edge by half a touch target; the pan is needed for an edge slot. */

const M = skyRigMetrics(NEW_YEAR_SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);
const N = 6;
const SLOTS = skySlots(NEW_YEAR_SKY);
const COS_PHI = Math.cos((NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180);
const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
] as const;

function screen(size: { width: number; height: number }, zone: number, slot: number, panX: number, depth: number) {
  const zoom = getFramedCameraZoom(size, NEW_YEAR_SHELL_VIEW.frameViewSize);
  const w = skyCoordToWorld(NEW_YEAR_SKY, SLOTS[slot], zone, N);
  const focusY = treeTopY(M, N) - depth;
  return { x: (w.x - panX) * zoom, y: (w.y - focusY) * COS_PHI * zoom, z: w.z };
}

describe("Find My projection (MFW-144)", () => {
  it("SFP1 every slot of zones 1, 2 and 6 at its pose is on the focus plane and inside every edge by half a touch target", () => {
    const margin = MIN_TOUCH_TARGET_PX / 2;
    for (const size of SIZES) {
      for (const zone of [1, 2, 6]) {
        for (let slot = 0; slot < SLOTS.length; slot++) {
          const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, zone, SLOTS[slot]);
          const p = screen(size, zone, slot, pose.panX, pose.depth);
          const label = `${size.width}x${size.height} zone ${zone} slot ${slot}`;
          expect(p.z, label).toBe(NEW_YEAR_SKY_RIG.focusZ);
          expect(Math.abs(p.x), label).toBeLessThanOrEqual(size.width / 2 - margin);
          expect(Math.abs(p.y), label).toBeLessThanOrEqual(size.height / 2 - margin);
        }
      }
    }
  });

  it("SFP2 zone 2, slot 32 at panX 0 is off screen horizontally; at its pose it is centred", () => {
    const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 2, SLOTS[32]);
    for (const size of SIZES) {
      expect(Math.abs(screen(size, 2, 32, 0, pose.depth).x)).toBeGreaterThan(size.width / 2);
      expect(screen(size, 2, 32, pose.panX, pose.depth).x).toBe(0);
    }
  });
});
