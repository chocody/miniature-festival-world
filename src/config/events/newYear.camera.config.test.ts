import { describe, expect, it } from "vitest";
import { CAMERA_FLIGHT_SPRING_CONFIG, SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR } from "@/config/camera.config";
import { RIVER_STRETCH_SWITCH_HYSTERESIS } from "@/config/world.config";
import { CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_PLAZA_FOCUS_Y, NEW_YEAR_SKY_RIG, NEW_YEAR_SKY_RISE } from "./newYear.camera.config";
import { NEW_YEAR_SHELL_VIEW } from "./newYear.scene.config";
import { NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, SKY_BASE_Y, SKY_PLANE_Z, SKY_ZONE_HEIGHT } from "./newYear.sky.config";

const EPS = 1e-9;
const PHI = (NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * Math.PI) / 180;

describe("New Year sky camera config (MFW-137)", () => {
  it("NCC1 is frozen, PAN, on the sky plane, with the river hysteresis and the camera-flight spring", () => {
    expect(Object.isFrozen(NEW_YEAR_SKY_RIG)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_SKY_FLIGHT)).toBe(true);
    expect(NEW_YEAR_SKY_RIG.horizontal).toBe("PAN");
    expect(NEW_YEAR_SKY_RIG.focusZ).toBe(SKY_PLANE_Z);
    expect(NEW_YEAR_SKY_RIG.bandSwitchHysteresis).toBe(RIVER_STRETCH_SWITCH_HYSTERESIS);
    expect(NEW_YEAR_SKY_RIG.bandSwitchHysteresis).toBeLessThan(SKY_ZONE_HEIGHT / 2);
    expect(NEW_YEAR_SKY_FLIGHT).toMatchObject(CAMERA_FLIGHT_SPRING_CONFIG);
  });

  it("NCC2 the plaza focus lies on the SHELL line of sight, cameraDistance from the SHELL camera", () => {
    const [tx, ty, tz] = NEW_YEAR_SHELL_VIEW.target;
    const cam = [tx, ty + NEW_YEAR_SHELL_VIEW.cameraDistance * Math.sin(PHI), tz + NEW_YEAR_SHELL_VIEW.cameraDistance * Math.cos(PHI)];
    const f = [0, NEW_YEAR_SKY_PLAZA_FOCUS_Y, SKY_PLANE_Z];
    const dir = [0, -Math.sin(PHI), -Math.cos(PHI)];
    const v = [f[0] - cam[0], f[1] - cam[1], f[2] - cam[2]];
    const t = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    expect(Math.hypot(v[0] - t * dir[0], v[1] - t * dir[1], v[2] - t * dir[2])).toBeLessThan(EPS);
    expect(Math.abs(t - NEW_YEAR_SKY_RIG.cameraDistance)).toBeLessThan(EPS);
  });

  it("NCC3 the camera distance sits between the near and far planes", () => {
    expect(NEW_YEAR_SKY_RIG.cameraDistance).toBeGreaterThan(SCENE_CAMERA_NEAR);
    expect(NEW_YEAR_SKY_RIG.cameraDistance).toBeLessThan(SCENE_CAMERA_FAR);
  });

  it("NCC4 the plaza focus is below the middle of the newest zone", () => {
    expect(NEW_YEAR_SKY_PLAZA_FOCUS_Y).toBeLessThan(SKY_BASE_Y + SKY_ZONE_HEIGHT / 2);
  });

  it("NCC5 the sky rise spring is frozen and equals the Christmas tree rise spring (no new number)", () => {
    expect(Object.isFrozen(NEW_YEAR_SKY_RISE)).toBe(true);
    expect(NEW_YEAR_SKY_RISE).toEqual(CHRISTMAS_TREE_RISE);
  });
});
