import { describe, expect, it } from "vitest";
import { CHRISTMAS_FRAME_VIEW_SIZE } from "./christmas.camera.config";
import { CHRISTMAS_HERO } from "./christmas.hero.config";
import { CHRISTMAS_CAMERA_DISTANCE } from "./christmas.scene.config";
import { TREE_RADIUS_MAX } from "./christmas.tree.config";
import { SCENE_CAMERA_NEAR } from "../camera.config";
import { PINCH_ZOOM_MAX } from "../interaction.config";
import { ORNAMENT_MODEL_RADIUS } from "../ornamentModels.config";

describe("CHRISTMAS_HERO (MFW-106)", () => {
  it("HC1 has positive scale and a fraction strictly inside the camera range", () => {
    expect(CHRISTMAS_HERO.baseScale).toBeGreaterThan(0);
    expect(CHRISTMAS_HERO.distanceFraction).toBeGreaterThan(0);
    expect(CHRISTMAS_HERO.distanceFraction).toBeLessThan(1);
  });

  it("HC2 the most zoomed hero fits the framed width", () => {
    expect(2 * CHRISTMAS_HERO.baseScale * ORNAMENT_MODEL_RADIUS * PINCH_ZOOM_MAX).toBeLessThanOrEqual(CHRISTMAS_FRAME_VIEW_SIZE.width);
  });

  it("HC3 the hero is in front of the tree and past the near plane", () => {
    const front = CHRISTMAS_HERO.distanceFraction * CHRISTMAS_CAMERA_DISTANCE - CHRISTMAS_HERO.baseScale * PINCH_ZOOM_MAX;
    expect(front).toBeGreaterThan(TREE_RADIUS_MAX + CHRISTMAS_FRAME_VIEW_SIZE.height / 2);
    expect((1 - CHRISTMAS_HERO.distanceFraction) * CHRISTMAS_CAMERA_DISTANCE).toBeGreaterThan(SCENE_CAMERA_NEAR);
  });
});
