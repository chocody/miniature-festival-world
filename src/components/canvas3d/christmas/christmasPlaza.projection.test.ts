// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_CAMERA_ELEVATION_DEG, CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_PLAZA } from "@/config/events/christmas.look.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE, TREE_RADIUS_MAX } from "@/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";

/*
 * MFW-102: the plaza ring path is visible at the default framing (yaw 0). Pure orthographic projection, same helpers as
 * growingTreeLayout.giftPile.test.ts (copied): yaw ψ, elevation φ, the camera along (sin ψ cos φ, sin φ, cos ψ cos φ).
 */
type Vec3 = readonly [number, number, number];
type Size = { readonly width: number; readonly height: number };
const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function basis(yaw: number, elev: number) {
  const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up: Vec3 = [-Math.sin(yaw) * Math.sin(elev), Math.cos(elev), -Math.cos(yaw) * Math.sin(elev)];
  return { right, up };
}
function project(p: Vec3, yaw: number, elev: number, zoom: number): readonly [number, number] {
  const { right, up } = basis(yaw, elev);
  return [zoom * dot(p, right), zoom * dot(p, up)];
}

const ELEV = CHRISTMAS_CAMERA_ELEVATION_DEG * DEG;
const PHONE: Size = { width: 390, height: 844 };
const DESKTOP: Size = { width: 1440, height: 900 };
const RC = CHRISTMAS_PLAZA.radius - CHRISTMAS_PLAZA.ringPath.width / 2;
const RING_Y = CHRISTMAS_TREE.groundY + CHRISTMAS_PLAZA.ringPath.liftY;

/** Screen offset (px from the viewport centre) of a world point at the default framing of n bands (newest band). */
function screenOf(p: Vec3, size: Size, n: number): readonly [number, number] {
  const layout = growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: n }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);
  const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
  return project([p[0], p[1] - layout.focusY, p[2]], 0, ELEV, zoom);
}
const inView = ([sx, sy]: readonly [number, number], size: Size) => Math.abs(sx) <= size.width / 2 && Math.abs(sy) <= size.height / 2;

describe("plaza ring path projection (MFW-102)", () => {
  it("PZ1 the ring's front arc is in view, below the lowest tier's front rim", () => {
    const cases: [Size, number][] = [
      [PHONE, 1],
      [PHONE, 2],
      [PHONE, 12],
      [DESKTOP, 2],
      [DESKTOP, 12],
    ];
    for (const [size, n] of cases) {
      const tag = `${size.width}×${size.height} N${n}`;
      const front = screenOf([0, RING_Y, RC], size, n);
      const rim = screenOf([0, CHRISTMAS_TREE.groundY + CHRISTMAS_TREE.trunkHeight, TREE_RADIUS_MAX], size, n);
      expect(inView(front, size), `${tag} front ${front.join(",")}`).toBe(true);
      expect(front[1], tag).toBeLessThan(rim[1]);
    }
  });

  it("PZ2 on desktop both side points of the ring are in view for 1, 2 and 12 bands", () => {
    for (const n of [1, 2, 12]) {
      for (const sign of [-1, 1]) {
        const side = screenOf([sign * RC, RING_Y, 0], DESKTOP, n);
        expect(inView(side, DESKTOP), `N${n} ${sign} ${side.join(",")}`).toBe(true);
      }
    }
  });
});
