// @vitest-environment node
import { Group } from "three";
import { describe, expect, it } from "vitest";
import { applyHeroPose } from "./heroPose";

describe("applyHeroPose (MFW-140)", () => {
  it("HP1 sets yaw and base scale times zoom, mutating the target in place", () => {
    const target = new Group();
    const { rotation, scale } = target;
    applyHeroPose(target, { yaw: 0.5, zoom: 2 }, 1);
    expect(target.rotation.y).toBe(0.5);
    expect(target.scale.x).toBe(2);
    applyHeroPose(target, { yaw: 0.5, zoom: 2 }, 1.2);
    expect(target.scale.x).toBeCloseTo(2.4);
    expect(target.scale.y).toBeCloseTo(2.4);
    expect(target.scale.z).toBeCloseTo(2.4);
    expect(target.rotation).toBe(rotation);
    expect(target.scale).toBe(scale);
  });
});
