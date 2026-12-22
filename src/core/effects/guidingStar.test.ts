import { describe, expect, it } from "vitest";
import { CAMERA_FLIGHT_SPRING_CONFIG } from "@/config/camera.config";
import { CHRISTMAS_CAMERA_ELEVATION_DEG, CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_GUIDING_STAR_PATH as SPEC } from "@/config/events/christmas.guidingStar.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { PINCH_ZOOM_MAX, PINCH_ZOOM_MIN } from "@/config/interaction.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import {
  beginTreeRigFlight,
  bandFocusDepth,
  createTreeRigState,
  endTreeRigFlight,
  getTreeFindMyPose,
  treeBandMetrics,
  treeRigYawTo,
  treeTopY,
} from "@/core/camera/treeRig";
import type { NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import { slotsOfBand, tierDepthFromTop, tierShape, treeCoordDepth, treeCoordToWorld } from "@/core/world/growingTree";
import {
  cancelGuidingStar,
  createGuidingStar,
  startGuidingStar,
  stepGuidingStar,
  tickGuidingClock,
  type GuidingStarState,
  type GuidingStarView,
} from "./guidingStar";

const M = treeBandMetrics(CHRISTMAS_TREE, CHRISTMAS_STAR_HEIGHT);
const BANDS = 12;
const ELEVATION = (CHRISTMAS_CAMERA_ELEVATION_DEG * Math.PI) / 180;
const SIN = Math.sin(ELEVATION);
const COS = Math.cos(ELEVATION);
const EPS = 1e-9;
const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
type Size = keyof typeof SIZES;

/** Position on the view plane, in half views (|x|, |y| ≤ 1 = in view). */
function onScreen(s: GuidingStarState, view: GuidingStarView) {
  const a = s.angleRad - view.yawRad;
  const forward = s.radius * Math.cos(a);
  return { x: (s.radius * Math.sin(a)) / view.halfWidth, y: (-(s.depth - view.depth) * COS - forward * SIN) / view.halfHeight };
}

/** Steps from the star towards the (orthographic) camera: false when a tier of the tree is in the way. */
function seen(s: GuidingStarState, view: GuidingStarView): boolean {
  const toCamera = { x: Math.sin(view.yawRad) * COS, up: SIN, z: Math.cos(view.yawRad) * COS };
  const lastTier = 40;
  for (let t = 0; t < 5; t += 0.05) {
    const depth = s.depth - toCamera.up * t;
    const r = Math.hypot(s.radius * Math.sin(s.angleRad) + toCamera.x * t, s.radius * Math.cos(s.angleRad) + toCamera.z * t);
    for (let tier = 0; tier < lastTier; tier++) {
      const { height, topRadius, bottomRadius } = tierShape(CHRISTMAS_TREE, tier);
      const k = (depth - tierDepthFromTop(CHRISTMAS_TREE, tier)) / height;
      if (k >= 0 && k <= 1 && r < topRadius + (bottomRadius - topRadius) * k) return false;
    }
  }
  return true;
}

interface Frame {
  star: GuidingStarState;
  view: GuidingStarView;
  screen: { x: number; y: number };
  landed: boolean;
}

/** The real camera rig flown by the camera's spring (react-spring: 1 ms steps, at most 64 ms per frame). */
function createFlight(size: Size, pinch: number, fromBand: number) {
  const rig = createTreeRigState(bandFocusDepth(M, BANDS, fromBand));
  const zoom = getFramedCameraZoom(SIZES[size], CHRISTMAS_FRAME_VIEW_SIZE) * pinch;
  const view: GuidingStarView = {
    yawRad: 0,
    depth: 0,
    yawLeftRad: 0,
    elevationRad: ELEVATION,
    halfWidth: SIZES[size].width / 2 / zoom,
    halfHeight: SIZES[size].height / 2 / zoom,
    flying: false,
  };
  const star = createGuidingStar();
  const v = { yaw: 0, depth: 0 };
  const { tension, friction } = CAMERA_FLIGHT_SPRING_CONFIG;
  let now = 1_000;
  return {
    rig,
    view,
    star,
    lead(coord: NormalizedCylindricalCoord, band: number) {
      const to = getTreeFindMyPose(rig, M, BANDS, band, coord.angleDeg);
      if (to.yawRad !== rig.yawRad || to.depth !== rig.depth) beginTreeRigFlight(rig, to);
      startGuidingStar(star, coord, CHRISTMAS_TREE, SPEC);
    },
    frame(dtMs: number): Frame {
      now += dtMs;
      if (rig.phase === "FLIGHT") {
        for (let i = 0; i < Math.min(64, dtMs); i++) {
          v.yaw += (tension * (rig.targetYawRad - rig.yawRad) - friction * v.yaw) / 1_000;
          v.depth += (tension * (rig.targetDepth - rig.depth) - friction * v.depth) / 1_000;
          rig.yawRad += v.yaw / 1_000;
          rig.depth += v.depth / 1_000;
        }
        endTreeRigFlight(rig, rig.yawRad, rig.depth, 1e-3);
      }
      view.yawRad = rig.yawRad;
      view.depth = rig.depth;
      view.yawLeftRad = treeRigYawTo(rig, star.targetAngleRad);
      view.flying = rig.phase === "FLIGHT";
      const landed = stepGuidingStar(star, tickGuidingClock(star, now, SPEC.frameCapMs), view, CHRISTMAS_TREE, SPEC) === "landed";
      return { star: { ...star }, view: { ...view }, screen: onScreen(star, view), landed };
    },
    /** Every frame up to and with the landing. */
    fly(dtMs: number): Frame[] {
      const frames: Frame[] = [];
      while (frames.length < 1_000 && !frames.at(-1)?.landed) frames.push(this.frame(dtMs));
      return frames;
    },
  };
}

const slot = (band: number, angleDeg: number) =>
  slotsOfBand(CHRISTMAS_TREE, band).reduce((best, s) => (Math.abs(s.angleDeg - angleDeg) < Math.abs(best.angleDeg - angleDeg) ? s : best));
const expectAtOrnament = (f: Frame, coord: NormalizedCylindricalCoord) => {
  const p = treeCoordToWorld(CHRISTMAS_TREE, coord, BANDS);
  expect(Math.cos(f.star.angleRad - (coord.angleDeg * Math.PI) / 180)).toBeCloseTo(1, 4);
  expect(f.star.radius).toBeCloseTo(Math.hypot(p.x, p.z) + SPEC.landOut, 6);
  const off = treeTopY(M, BANDS) - f.star.depth - (p.y - SPEC.landDrop);
  if (Math.abs(off) < 0.005) return;
  // Zoomed in, an ornament can be just out of view: the star stops at the edge, on its side.
  expect(Math.abs(f.screen.y)).toBeCloseTo(1, 6);
  expect(off * f.screen.y).toBeLessThan(0);
};

const FLIGHTS = [
  { name: "long way up, far side", from: 12, to: 2, angle: 195 },
  { name: "long way up, the other way round", from: 12, to: 3, angle: 165 },
  { name: "long way down", from: 1, to: 12, angle: 90 },
  { name: "to the crown", from: 6, to: 1, angle: 300 },
  { name: "round the same band", from: 5, to: 5, angle: 180 },
  { name: "straight up, no turn", from: 9, to: 4, angle: 0 },
  { name: "a hop to an ornament in front", from: 5, to: 5, angle: 0 },
] as const;

describe("guiding star path (MFW-170)", () => {
  for (const size of ["phone", "desktop"] as const) {
    for (const f of FLIGHTS) {
      it(`GP1 ${size}, ${f.name}: starts in the middle, stays in view, seen and ahead, and lands on the ornament after the camera`, () => {
        for (const pinch of [PINCH_ZOOM_MIN, 1, PINCH_ZOOM_MAX]) {
          const coord = slot(f.to, f.angle);
          const flight = createFlight(size, pinch, f.from);
          flight.lead(coord, f.to);
          const { targetYawRad, yawRad, targetDepth, depth } = flight.rig;
          const turn = Math.sign(targetYawRad - yawRad);
          const travel = Math.sign(targetDepth - depth);
          const frames = flight.fly(16);
          expect(frames[0].screen.x).toBeCloseTo(0, 1);
          expect(frames[0].screen.y).toBeCloseTo(0, 1);
          for (const { star, view, screen } of frames) {
            expect(Math.abs(screen.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(screen.y)).toBeLessThanOrEqual(1);
            expect(seen(star, view)).toBe(true);
            if (!view.flying) continue;
            // Ahead: on the side the camera turns to, and above / below its focus the way it travels.
            expect(star.leadRad * turn).toBeGreaterThanOrEqual(-EPS);
            if (Math.abs(targetDepth - view.depth) > SPEC.fullDepth) expect(-screen.y * travel).toBeGreaterThanOrEqual(-EPS);
          }
          const last = frames.at(-1)!;
          expect(last.view.flying).toBe(false);
          expectAtOrnament(last, coord);
          const seconds = (frames.length * 16) / 1_000;
          expect(seconds).toBeGreaterThan(0.9);
          expect(seconds).toBeLessThan(1.7);
        }
      });
    }
  }

  it("GP2 it moves smoothly on the screen: no jump between two frames, whatever the camera does", () => {
    for (const f of FLIGHTS) {
      const flight = createFlight("phone", 1, f.from);
      flight.lead(slot(f.to, f.angle), f.to);
      const frames = flight.fly(16);
      for (let i = 1; i < frames.length; i++) {
        const a = frames[i - 1].screen;
        const b = frames[i].screen;
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.12);
      }
    }
  });

  it("GP3 a hop to an ornament in front of the camera is still a visible swing", () => {
    const flight = createFlight("phone", 1, 5);
    flight.lead(slot(5, 0), 5);
    const xs = flight.fly(16).map((f) => f.screen.x * f.view.halfWidth);
    expect(Math.max(...xs.map(Math.abs))).toBeGreaterThan(0.6);
  });

  it("GP4 a slow device: the star slows down with the camera, never lands first and stays in view", () => {
    const coord = slot(2, 195);
    const flight = createFlight("phone", 1, 12);
    flight.lead(coord, 2);
    const frames = flight.fly(400);
    expect(frames.length).toBeGreaterThan(20);
    for (const { screen } of frames) expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThanOrEqual(1);
    expect(frames.at(-1)!.view.flying).toBe(false);
    expectAtOrnament(frames.at(-1)!, coord);
  });

  it("GP5 it waits for a camera that is still flying", () => {
    const flight = createFlight("phone", 1, 5);
    flight.lead(slot(5, 0), 5);
    const { star, view } = flight;
    view.flying = true;
    view.depth = flight.rig.depth;
    const event = () => stepGuidingStar(star, 64, view, CHRISTMAS_TREE, SPEC);
    for (let i = 0; i < 200; i++) expect(event()).toBe("none");
    expect(star.phase).toBe("lead");
    view.flying = false;
    let steps = 0;
    while (event() !== "landed") steps++;
    expect(steps).toBeLessThan(10);
  });

  it("GP6 a retarget turns from where the star is, takes the camera's way round and lands once, on the new ornament", () => {
    const flight = createFlight("desktop", 1, 12);
    flight.lead(slot(2, 165), 2);
    let before = flight.frame(16);
    for (let i = 0; i < 12; i++) before = flight.frame(16);
    const next = slot(4, 195); // past half a turn: the camera goes on the same way
    flight.lead(next, 4);
    const after = flight.frame(16);
    expect(Math.hypot(after.screen.x - before.screen.x, after.screen.y - before.screen.y)).toBeLessThan(0.12);
    expect(after.star.scale).toBeGreaterThan(0.9);
    expect(after.view.yawLeftRad).toBeGreaterThan(0);
    const frames = flight.fly(16);
    expectAtOrnament(frames.at(-1)!, next);
    for (let i = 0; i < 60; i++) expect(flight.frame(16).landed).toBe(false);
    expect(flight.star.phase).toBe("idle");
  });

  it("GP7 after landing it swells and goes; a cancel ends it at once and nothing lands", () => {
    const flight = createFlight("phone", 1, 5);
    flight.lead(slot(5, 0), 5);
    flight.fly(16);
    let largest = 0;
    let steps = 0;
    while (flight.star.phase === "land") {
      largest = Math.max(largest, flight.frame(16).star.scale);
      steps++;
    }
    expect(largest).toBeGreaterThan(1.1);
    expect(steps * 16).toBeLessThanOrEqual(SPEC.landMs + 32);
    expect(flight.star.scale).toBe(0);

    flight.lead(slot(5, 90), 5);
    flight.frame(16);
    cancelGuidingStar(flight.star);
    for (let i = 0; i < 200; i++) expect(flight.frame(16).landed).toBe(false);
    expect(flight.star.phase).toBe("idle");
  });

  it("GP8 tree space only: the target does not depend on the band count", () => {
    const s = createGuidingStar();
    const coord = slot(3, 100);
    startGuidingStar(s, coord, CHRISTMAS_TREE, SPEC);
    expect(s.targetDepth).toBeCloseTo(treeCoordDepth(CHRISTMAS_TREE, coord) + SPEC.landDrop, 12);
    for (const n of [3, 4, 50]) {
      expect(treeTopY(M, n) - treeCoordDepth(CHRISTMAS_TREE, coord)).toBeCloseTo(treeCoordToWorld(CHRISTMAS_TREE, coord, n).y, 9);
    }
  });
});
