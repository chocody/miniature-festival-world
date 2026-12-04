// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CAMERA_FLIGHT_SPRING_CONFIG, CAMERA_PAN_REST_EPSILON, CAMERA_PAN_STOP_SPEED } from "@/config/camera.config";
import {
  CHRISTMAS_CAMERA_DISTANCE,
  CHRISTMAS_GIFT_PILE_RESERVATION,
  CHRISTMAS_SNOW_GROUND,
  CHRISTMAS_STAR_HEIGHT,
  CHRISTMAS_TREE_LOOK,
  CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP,
  CHRISTMAS_TREE_RADIAL_SEGMENTS,
  CHRISTMAS_TREE_RISE,
  CHRISTMAS_TRUNK_RADIAL_SEGMENTS,
} from "./christmas.scene.config";
import { CHRISTMAS_TREE } from "./christmas.tree.config";

describe("christmas scene config (MFW-100)", () => {
  it("SC1 every number is finite and > 0, every object frozen", () => {
    const numbers = [
      CHRISTMAS_TREE_LOOK.trunkRadius,
      CHRISTMAS_TREE_LOOK.star.points,
      CHRISTMAS_TREE_LOOK.star.outerRadius,
      CHRISTMAS_TREE_LOOK.star.innerRadius,
      CHRISTMAS_TREE_LOOK.star.depth,
      CHRISTMAS_TREE_LOOK.star.material.emissiveIntensity!,
      CHRISTMAS_STAR_HEIGHT,
      CHRISTMAS_SNOW_GROUND.radius,
      CHRISTMAS_SNOW_GROUND.segments,
      CHRISTMAS_GIFT_PILE_RESERVATION.footprintRadius,
      CHRISTMAS_GIFT_PILE_RESERVATION.height,
      CHRISTMAS_TREE_RADIAL_SEGMENTS,
      CHRISTMAS_TRUNK_RADIAL_SEGMENTS,
      CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP,
      CHRISTMAS_CAMERA_DISTANCE,
    ];
    for (const n of numbers) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
    expect(Number.isFinite(CHRISTMAS_GIFT_PILE_RESERVATION.angleDeg)).toBe(true);
    for (const o of [
      CHRISTMAS_TREE_LOOK,
      CHRISTMAS_TREE_LOOK.foliage,
      CHRISTMAS_TREE_LOOK.trunk,
      CHRISTMAS_TREE_LOOK.star,
      CHRISTMAS_TREE_LOOK.star.material,
      CHRISTMAS_SNOW_GROUND,
      CHRISTMAS_SNOW_GROUND.material,
      CHRISTMAS_GIFT_PILE_RESERVATION,
    ]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("SC2 the skirt cap is 15 and the star height is 0.35·(1 + cos 36°)", () => {
    expect(CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP).toBe(15);
    expect(Math.abs(CHRISTMAS_STAR_HEIGHT - 0.35 * (1 + Math.cos((36 * Math.PI) / 180)))).toBeLessThanOrEqual(1e-12);
  });

  it("SC3 the gift pile fits under the lowest skirt and below the trunk height", () => {
    expect(CHRISTMAS_TREE_LOOK.trunkRadius + CHRISTMAS_GIFT_PILE_RESERVATION.footprintRadius).toBeLessThanOrEqual(
      CHRISTMAS_TREE.skirtTier.bottomRadius,
    );
    expect(CHRISTMAS_GIFT_PILE_RESERVATION.height).toBeLessThanOrEqual(CHRISTMAS_TREE.trunkHeight);
  });

  it("SR1 (MFW-109) the tree rise is the camera-flight spring with the camera pan's rest thresholds; frozen", () => {
    expect(Object.isFrozen(CHRISTMAS_TREE_RISE)).toBe(true);
    expect(CHRISTMAS_TREE_RISE.mass).toBe(CAMERA_FLIGHT_SPRING_CONFIG.mass);
    expect(CHRISTMAS_TREE_RISE.tension).toBe(CAMERA_FLIGHT_SPRING_CONFIG.tension);
    expect(CHRISTMAS_TREE_RISE.friction).toBe(CAMERA_FLIGHT_SPRING_CONFIG.friction);
    expect(CHRISTMAS_TREE_RISE.stepMs).toBeGreaterThan(0);
    expect(CHRISTMAS_TREE_RISE.restEpsilon).toBe(CAMERA_PAN_REST_EPSILON);
    expect(CHRISTMAS_TREE_RISE.restSpeed).toBe(CAMERA_PAN_STOP_SPEED);
  });
});
