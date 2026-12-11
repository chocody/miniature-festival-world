// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CAMERA_PAN_MAX_RELEASE_SPEED, CAMERA_PAN_RELEASE_IDLE_MS } from "@/config/camera.config";
import { NEW_YEAR_PLAZA_TURN, NEW_YEAR_PLAZA_TURN_GROUND } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_VILLAGE_RING_OFFSETS } from "@/config/events/newYear.village.config";
import { SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import {
  applyPlazaTurnDrag,
  createPlazaTurnState,
  endPlazaTurnDrag,
  plazaTurnRotationY,
  rayStartsPlazaTurn,
  stepPlazaTurn,
} from "./plazaTurn";

/* MFW-167 (backlog 17-32): the New Year plaza turntable state. */

const ZOOM = 50;
const R = NEW_YEAR_PLAZA_TURN.orbitDragRadius;
const FRAME_MS = 16;

describe("plazaTurn (MFW-167)", () => {
  it("PT1 the house ring follows the finger: a drag of dx px turns the plaza by dx / (zoom × R); right turns the front right", () => {
    expect(R).toBe(NEW_YEAR_PLAZA.radius + NEW_YEAR_VILLAGE_RING_OFFSETS.houses);
    const turn = createPlazaTurnState();
    expect(plazaTurnRotationY(turn)).toBe(0);
    applyPlazaTurnDrag(turn, 40, ZOOM, 0, NEW_YEAR_PLAZA_TURN);
    const theta = plazaTurnRotationY(turn);
    expect(theta).toBeCloseTo(40 / (ZOOM * R), 12);
    // Rotation about +Y by θ moves the front point (0, 0, R) to x = R sin θ (screen right).
    expect(R * Math.sin(theta)).toBeGreaterThan(0);
    applyPlazaTurnDrag(turn, -40, ZOOM, 10, NEW_YEAR_PLAZA_TURN);
    expect(plazaTurnRotationY(turn)).toBeCloseTo(0, 12);
    expect(turn.depth).toBe(0);
  });

  it("PT2 a quick release coasts on in the drag direction, slows and stops; the depth stays 0", () => {
    const turn = createPlazaTurnState();
    applyPlazaTurnDrag(turn, 10, ZOOM, 0, NEW_YEAR_PLAZA_TURN);
    applyPlazaTurnDrag(turn, 10, ZOOM, FRAME_MS, NEW_YEAR_PLAZA_TURN);
    expect(Math.abs(turn.velocityOrbit)).toBeLessThanOrEqual(CAMERA_PAN_MAX_RELEASE_SPEED);
    expect(endPlazaTurnDrag(turn, FRAME_MS + 1, false)).toBe(true);
    expect(turn.phase).toBe("COAST");
    let before = plazaTurnRotationY(turn);
    let steps = 0;
    while (stepPlazaTurn(turn, FRAME_MS, NEW_YEAR_PLAZA_TURN)) {
      const now = plazaTurnRotationY(turn);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
      expect(turn.depth).toBe(0);
      steps++;
      expect(steps).toBeLessThan(10_000);
    }
    expect(steps).toBeGreaterThan(0);
    expect(turn.phase).toBe("MANUAL");
    expect(plazaTurnRotationY(turn)).toBeGreaterThan(20 / (ZOOM * R));
  });

  it("PT3 reduced motion: the release never coasts; a release after the finger stopped or a cancel does not either", () => {
    const drag = () => {
      const turn = createPlazaTurnState();
      applyPlazaTurnDrag(turn, 10, ZOOM, 0, NEW_YEAR_PLAZA_TURN);
      applyPlazaTurnDrag(turn, 10, ZOOM, FRAME_MS, NEW_YEAR_PLAZA_TURN);
      return turn;
    };
    for (const [time, reduced] of [
      [FRAME_MS + 1, true],
      [FRAME_MS + CAMERA_PAN_RELEASE_IDLE_MS + 1, false],
      [null, false],
    ] as const) {
      const turn = drag();
      const at = plazaTurnRotationY(turn);
      expect(endPlazaTurnDrag(turn, time, reduced)).toBe(false);
      expect(turn.phase).toBe("MANUAL");
      expect(stepPlazaTurn(turn, FRAME_MS, NEW_YEAR_PLAZA_TURN)).toBe(false);
      expect(plazaTurnRotationY(turn)).toBe(at);
    }
  });

  it("PT4 a ray starts a turn only when it meets the plaza ground in front of the sky plane", () => {
    const g = NEW_YEAR_PLAZA_TURN_GROUND;
    expect(g).toEqual({
      groundY: NEW_YEAR_PLAZA.groundY,
      groundRadius: NEW_YEAR_PLAZA.groundRadius,
      skyPlaneZ: SKY_PLANE_Z,
    });
    const down = {
      dx: 0,
      dy: -Math.sin(Math.PI / 9),
      dz: -Math.cos(Math.PI / 9),
    };
    // A ray that lands at z: origin = landing point − 10 × direction.
    const landingAt = (x: number, z: number) =>
      rayStartsPlazaTurn(x - 10 * down.dx, g.groundY - 10 * down.dy, z - 10 * down.dz, down.dx, down.dy, down.dz, g);
    expect(landingAt(0, 0)).toBe(true);
    expect(landingAt(3, 2)).toBe(true);
    expect(landingAt(0, SKY_PLANE_Z)).toBe(true);
    expect(landingAt(0, SKY_PLANE_Z - 0.01)).toBe(false);
    expect(landingAt(g.groundRadius + 0.01, 0)).toBe(false);
    expect(rayStartsPlazaTurn(0, 5, 5, 0, 0, -1, g)).toBe(false);
    expect(rayStartsPlazaTurn(0, 5, 5, 0, 0.1, -1, g)).toBe(false);
    expect(rayStartsPlazaTurn(0, 5, 5, Number.NaN, Number.NaN, Number.NaN, g)).toBe(false);
  });
});
