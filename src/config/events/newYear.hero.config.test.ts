import { describe, expect, it } from "vitest";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR } from "../camera.config";
import { STAR_HERO_LOD, STAR_MODEL_RADIUS } from "../starModels.config";
import { NEW_YEAR_HERO, NEW_YEAR_LIGHT_PRESET } from "./newYear.hero.config";

describe("NEW_YEAR_HERO (MFW-140)", () => {
  it("NC1 is frozen and the hero sits between the camera planes", () => {
    expect(Object.isFrozen(NEW_YEAR_HERO)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_HERO.frameViewSize)).toBe(true);
    expect(NEW_YEAR_HERO.baseScale).toBeGreaterThan(0);
    expect(SCENE_CAMERA_NEAR + NEW_YEAR_HERO.baseScale * STAR_MODEL_RADIUS).toBeLessThan(NEW_YEAR_HERO.cameraDistance);
    expect(NEW_YEAR_HERO.cameraDistance).toBeLessThan(SCENE_CAMERA_FAR);
  });

  it("NC2 the light preset is NIGHT and the hero LOD is full", () => {
    expect(NEW_YEAR_LIGHT_PRESET).toBe("NIGHT");
    expect(STAR_HERO_LOD).toBe("full");
  });
});
