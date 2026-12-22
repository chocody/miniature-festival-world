// @vitest-environment node
import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR } from "@/config/camera.config";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import {
  NEW_YEAR_HERO_ANCHOR,
  NEW_YEAR_SCULPTURE,
  NEW_YEAR_SCULPTURE_TEXT_HEIGHT,
  NEW_YEAR_SHELL_VIEW,
  NEW_YEAR_SKY_BACKDROP,
  sculptureSignPoint,
} from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { skyRigBounds } from "@/core/camera/skyRig";
import { bandFocusDepth, createTreeRigState, treeTopY } from "@/core/camera/treeRig";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { INTERACTION_MODES } from "@/core/interaction";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import { skyBackdropLayout } from "@/core/world/skyBackdrop";
import { skyZoneRect } from "@/core/world/constellationSky";
import {
  applyNewYearCameraPose,
  applyNewYearSkyPose,
  newYearCameraPose,
  newYearSkyLift,
  NEW_YEAR_SKY_RIG_METRICS,
  NEW_YEAR_HERO_POSE,
  NEW_YEAR_SHELL_POSE,
  type NewYearCameraPose,
} from "./newYearCamera";

/*
 * Pure orthographic projection (no three), copied from constellationSky.projection.test.ts: yaw 0, elevation φ. The camera sits at
 * target + distance·dir with dir = (0, sin φ, cos φ) and looks along −dir; right = (1, 0, 0), up = (0, cos φ, −sin φ).
 */
type Vec3 = readonly [number, number, number];
type Size = { readonly width: number; readonly height: number };
const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const PHI = NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * DEG;
const RIGHT: Vec3 = [1, 0, 0];
const UP: Vec3 = [0, Math.cos(PHI), -Math.sin(PHI)];
const DIR: Vec3 = [0, Math.sin(PHI), Math.cos(PHI)];
const FWD: Vec3 = [0, -DIR[1], -DIR[2]];

const SIZES: readonly Size[] = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const ZONE_COUNTS = [1, 2, 6, 300] as const;
const POSES = [NEW_YEAR_HERO_POSE, NEW_YEAR_SHELL_POSE] as const;

const cameraOf = (pose: NewYearCameraPose): Vec3 => [
  pose.target[0] + pose.distance * DIR[0],
  pose.target[1] + pose.distance * DIR[1],
  pose.target[2] + pose.distance * DIR[2],
];
const layoutOf = (n: number) => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, n, ZONE_STREAM_LOAD_RADIUS);

/** Ray of the screen point (sx, sy) world units from the view centre: origin on the camera, direction FWD. */
function rayOf(pose: NewYearCameraPose, sx: number, sy: number) {
  const c = cameraOf(pose);
  const o: Vec3 = [c[0] + sx * RIGHT[0] + sy * UP[0], c[1] + sx * RIGHT[1] + sy * UP[1], c[2] + sx * RIGHT[2] + sy * UP[2]];
  return { o, at: (t: number): Vec3 => [o[0] + t * FWD[0], o[1] + t * FWD[1], o[2] + t * FWD[2]] };
}

/** Depth of a world point along the view direction from the camera. */
const depthOf = (pose: NewYearCameraPose, p: Vec3) => {
  const c = cameraOf(pose);
  return dot([p[0] - c[0], p[1] - c[1], p[2] - c[2]], FWD);
};

describe("newYearCamera (MFW-135)", () => {
  it("NCAM1 CUSTOMIZE → HERO, every other mode → SHELL", () => {
    expect(newYearCameraPose("CUSTOMIZE")).toBe(NEW_YEAR_HERO_POSE);
    for (const mode of INTERACTION_MODES.filter((m) => m !== "CUSTOMIZE")) expect(newYearCameraPose(mode), mode).toBe(NEW_YEAR_SHELL_POSE);
    expect(newYearCameraPose(null)).toBe(NEW_YEAR_SHELL_POSE);
    expect(NEW_YEAR_HERO_POSE).toMatchObject({ id: "HERO", target: NEW_YEAR_HERO_ANCHOR, distance: NEW_YEAR_HERO.cameraDistance });
    expect(NEW_YEAR_SHELL_POSE).toMatchObject({ id: "SHELL", target: NEW_YEAR_SHELL_VIEW.target, distance: NEW_YEAR_SHELL_VIEW.cameraDistance });
    expect(Object.isFrozen(NEW_YEAR_HERO_POSE)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_SHELL_POSE)).toBe(true);
  });

  it("NCAM2 the pose puts the camera on its elevation and the target at the screen centre", () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, SCENE_CAMERA_NEAR, SCENE_CAMERA_FAR);
    applyNewYearCameraPose(camera, NEW_YEAR_SHELL_POSE, 80);
    camera.updateMatrixWorld(true);
    expect(camera.position.x).toBeCloseTo(0, 12);
    expect(camera.position.y).toBeCloseTo(3.4 + 12 * Math.sin(20 * DEG), 12);
    expect(camera.position.z).toBeCloseTo(12 * Math.cos(20 * DEG), 12);
    expect(camera.zoom).toBe(80);
    const ndc = new Vector3(...NEW_YEAR_SHELL_POSE.target).project(camera);
    expect(ndc.x).toBeCloseTo(0, 9);
    expect(ndc.y).toBeCloseTo(0, 9);
    applyNewYearCameraPose(camera, NEW_YEAR_HERO_POSE, 80);
    const want = cameraOf(NEW_YEAR_HERO_POSE);
    expect(camera.position.x).toBeCloseTo(want[0], 12);
    expect(camera.position.y).toBeCloseTo(want[1], 12);
    expect(camera.position.z).toBeCloseTo(want[2], 12);
    expect(want[1]).toBeCloseTo(3.2 + 10 * Math.sin(20 * DEG), 12);
  });

  it("NCAM3 every framed view: top corners hit the gradient, bottom corners hit the plaza ground", () => {
    for (const pose of POSES) {
      for (const size of SIZES) {
        const zoom = getFramedCameraZoom(size, pose.frameViewSize);
        const hw = size.width / 2 / zoom;
        const hh = size.height / 2 / zoom;
        // The ground disc reaches the gradient's foot across the whole view width.
        const gradientZ = NEW_YEAR_SKY.planeZ - NEW_YEAR_SKY_BACKDROP.gradientDepthOffset;
        expect(Math.hypot(hw, gradientZ), `${pose.id} ${size.width}`).toBeLessThanOrEqual(NEW_YEAR_PLAZA.groundRadius);
        for (const n of ZONE_COUNTS) {
          const l = layoutOf(n);
          const tag = `${pose.id} ${size.width}×${size.height} N${n}`;
          for (const sx of [-hw, hw]) {
            const top = rayOf(pose, sx, hh);
            const t = (l.gradientZ - top.o[2]) / FWD[2];
            const p = top.at(t);
            expect(p[1], `${tag} top y`).toBeLessThanOrEqual(l.topY);
            expect(p[1], `${tag} top above ground`).toBeGreaterThanOrEqual(l.bottomY);
            expect(Math.abs(p[0]), `${tag} top x`).toBeLessThanOrEqual(NEW_YEAR_SKY_BACKDROP.width / 2);
            const bottom = rayOf(pose, sx, -hh);
            const tg = (NEW_YEAR_PLAZA.groundY - bottom.o[1]) / FWD[1];
            const g = bottom.at(tg);
            expect(Math.hypot(g[0], g[2]), `${tag} bottom`).toBeLessThanOrEqual(NEW_YEAR_PLAZA.groundRadius);
            expect(g[2], `${tag} bottom in front of the gradient`).toBeGreaterThan(l.gradientZ);
          }
        }
      }
    }
  });

  /** MFW-165: the eight corners of the "2027" sign with its plinth. */
  const signCorners = (): Vec3[] => {
    const s = NEW_YEAR_SCULPTURE;
    const halfW = segmentTextWidth(s.text, s) / 2 + s.plinth.margin;
    const halfD = Math.max(s.plinth.depth, s.depth) / 2;
    const g = NEW_YEAR_PLAZA.groundY;
    const out: Vec3[] = [];
    for (const x of [-halfW, halfW]) {
      for (const y of [g, g + s.plinth.height + NEW_YEAR_SCULPTURE_TEXT_HEIGHT]) {
        for (const z of [-halfD, halfD]) {
          const w = sculptureSignPoint({ x, y, z });
          out.push([w.x, w.y, w.z]);
        }
      }
    }
    return out;
  };

  it("NCAM4 at SHELL the 2027 sign (MFW-165) sits below the newest zone on screen and inside the frame width", () => {
    const corners = signCorners();
    const signTop = Math.max(...corners.map((c) => dot(c, UP)));
    for (const n of ZONE_COUNTS) {
      const rect = skyZoneRect(NEW_YEAR_SKY, n, n);
      const zoneBottom = dot([rect.origin.x, rect.origin.y, rect.origin.z], UP);
      expect(zoneBottom - signTop, `N${n}`).toBeGreaterThan(0);
    }
    for (const c of corners) expect(Math.abs(c[0])).toBeLessThan(NEW_YEAR_SHELL_VIEW.frameViewSize.width / 2);
  });

  it("NCAM5 the ground, the N 300 gradient and the 2027 sign lie between the camera planes", () => {
    const r = NEW_YEAR_PLAZA.groundRadius;
    const g = NEW_YEAR_PLAZA.groundY;
    const l = layoutOf(300);
    const points: Vec3[] = [
      [r, g, 0],
      [-r, g, 0],
      [0, g, r],
      [0, g, -r],
      ...[l.left, l.right].flatMap((x) => [l.bottomY, l.topY].map((y): Vec3 => [x, y, l.gradientZ])),
      ...signCorners(),
    ];
    for (const pose of POSES) {
      for (const p of points) {
        const d = depthOf(pose, p);
        expect(d, `${pose.id} ${p.join(",")}`).toBeGreaterThan(SCENE_CAMERA_NEAR);
        expect(d, `${pose.id} ${p.join(",")}`).toBeLessThan(SCENE_CAMERA_FAR);
      }
    }
  });

  it("NCAM6 the sky rig at the plaza focus and panX 0 is exactly the SHELL pose", () => {
    const want = new OrthographicCamera(-1, 1, 1, -1, SCENE_CAMERA_NEAR, SCENE_CAMERA_FAR);
    applyNewYearCameraPose(want, NEW_YEAR_SHELL_POSE, 80);
    want.updateMatrixWorld(true);
    const wantDir = want.getWorldDirection(new Vector3());
    for (const n of ZONE_COUNTS) {
      const camera = new OrthographicCamera(-1, 1, 1, -1, SCENE_CAMERA_NEAR, SCENE_CAMERA_FAR);
      applyNewYearSkyPose(camera, createTreeRigState(bandFocusDepth(NEW_YEAR_SKY_RIG_METRICS, n, n)), n, 80);
      const dir = camera.getWorldDirection(new Vector3());
      expect(camera.zoom).toBe(80);
      for (const axis of ["x", "y", "z"] as const) {
        expect(camera.position[axis], `N${n} ${axis}`).toBeCloseTo(want.position[axis], 9);
        expect(dir[axis], `N${n} dir ${axis}`).toBeCloseTo(wantDir[axis], 9);
      }
    }
  });

  it("NCAM7 anywhere in the sky (any zone, pan from min to max) the view corners stay on the gradient", () => {
    const zoom = (size: Size) => getFramedCameraZoom(size, NEW_YEAR_SHELL_POSE.frameViewSize);
    const cases: readonly (readonly [number, readonly number[]])[] = [
      [2, [1]],
      [6, [1, 2, 3, 4, 5]],
      [300, [1, 2, 3, 297, 298, 299]],
    ];
    for (const size of SIZES) {
      const hw = size.width / 2 / zoom(size);
      const hh = size.height / 2 / zoom(size);
      for (const [n, zones] of cases) {
        const bounds = skyRigBounds(NEW_YEAR_SKY_RIG_METRICS, n, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
        for (const z of zones) {
          const l = skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, z, ZONE_STREAM_LOAD_RADIUS);
          const fy = treeTopY(NEW_YEAR_SKY_RIG_METRICS, n) - bandFocusDepth(NEW_YEAR_SKY_RIG_METRICS, n, z);
          for (const panX of [bounds.minPanX!, 0, bounds.maxPanX!]) {
            const pose: NewYearCameraPose = {
              id: "SHELL",
              target: [panX, fy, SKY_PLANE_Z],
              elevationDeg: NEW_YEAR_SKY_RIG.elevationDeg,
              distance: NEW_YEAR_SKY_RIG.cameraDistance,
              frameViewSize: NEW_YEAR_SHELL_POSE.frameViewSize,
            };
            for (const sx of [-hw, hw]) {
              for (const sy of [-hh, hh]) {
                const ray = rayOf(pose, sx, sy);
                const p = ray.at((l.gradientZ - ray.o[2]) / FWD[2]);
                const tag = `${size.width}×${size.height} N${n} z${z} pan${panX} (${sx > 0 ? "+" : "-"},${sy > 0 ? "+" : "-"})`;
                expect(p[1], `${tag} y`).toBeGreaterThanOrEqual(l.bottomY);
                expect(p[1], `${tag} y`).toBeLessThanOrEqual(l.topY);
                expect(Math.abs(p[0]), `${tag} x`).toBeLessThanOrEqual(NEW_YEAR_SKY_BACKDROP.width / 2);
              }
            }
          }
        }
      }
    }
  });

  it("NCAM8 (MFW-148) the sky lift is 0 at the plaza and in the HERO pose, and the climb of the camera higher up", () => {
    const camera = new OrthographicCamera();
    expect(newYearSkyLift(null, NEW_YEAR_SHELL_POSE)).toBe(0);
    applyNewYearCameraPose(camera, NEW_YEAR_SHELL_POSE, 1);
    expect(newYearSkyLift(camera, NEW_YEAR_SHELL_POSE)).toBeCloseTo(0, 9);
    const shellY = camera.position.y;
    camera.position.y = shellY + NEW_YEAR_SKY.rowPitch;
    expect(newYearSkyLift(camera, NEW_YEAR_SHELL_POSE)).toBeCloseTo(NEW_YEAR_SKY.rowPitch, 9);
    expect(newYearSkyLift(camera, NEW_YEAR_HERO_POSE)).toBe(0);
    camera.position.y = shellY - 1;
    expect(newYearSkyLift(camera, NEW_YEAR_SHELL_POSE)).toBe(0);
  });
});
