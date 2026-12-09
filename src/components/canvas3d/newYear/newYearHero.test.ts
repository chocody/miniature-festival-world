// @vitest-environment node
import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { applyNewYearCameraFraming } from "./newYearHero";

describe("applyNewYearCameraFraming (MFW-140)", () => {
  it("NF1 puts the camera on +Z looking at the origin, which projects to the screen centre", () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    applyNewYearCameraFraming(camera, 80);
    camera.updateMatrixWorld(true);
    expect(camera.position.toArray()).toEqual([0, 0, 10]);
    expect(camera.zoom).toBe(80);
    const dir = camera.getWorldDirection(new Vector3());
    expect(dir.x).toBeCloseTo(0);
    expect(dir.y).toBeCloseTo(0);
    expect(dir.z).toBeCloseTo(-1);
    const ndc = new Vector3(0, 0, 0).project(camera);
    expect(ndc.x).toBeCloseTo(0);
    expect(ndc.y).toBeCloseTo(0);
  });
});
