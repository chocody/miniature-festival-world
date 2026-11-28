// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_CAMERA_ELEVATION_DEG, CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE, TREE_ORNAMENT_HIT_RADIUS } from "@/config/events/christmas.tree.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { slotsOfBand, treeCoordToWorld } from "./growingTree";
import { trunkBasePropAnchor, type TrunkBasePropAnchor } from "./growingTreeLayout";

/*
 * MFW-100: a prop of the reserved gift-pile size at the reserved anchor covers no slot of the newest band at the default
 * framing. Pure orthographic projection, same helpers as growingTree.projection.test.ts (copied): yaw ψ, elevation φ, the camera
 * along (sin ψ cos φ, sin φ, cos ψ cos φ). The prop is a vertical cylinder.
 */
type Vec3 = readonly [number, number, number];
const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function basis(yaw: number, elev: number) {
  const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up: Vec3 = [-Math.sin(yaw) * Math.sin(elev), Math.cos(elev), -Math.cos(yaw) * Math.sin(elev)];
  const dir: Vec3 = [Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev)];
  return { right, up, dir };
}
function project(p: Vec3, yaw: number, elev: number, zoom: number): readonly [number, number] {
  const { right, up } = basis(yaw, elev);
  return [zoom * dot(p, right), zoom * dot(p, up)];
}
const angleDiff = (a: number, b: number) => {
  const d = (((a - b) % 360) + 360) % 360;
  return Math.min(d, 360 - d);
};

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;
const ELEV = CHRISTMAS_CAMERA_ELEVATION_DEG * DEG;

/** Number of front-half newest-band slots the cylinder prop covers at yaw ψ (degrees). */
function coveredSlots(prop: TrunkBasePropAnchor, n: number, yawDeg: number, zoom: number): number {
  const yaw = yawDeg * DEG;
  const { up, dir } = basis(yaw, ELEV);
  const bottom: Vec3 = [prop.x, prop.y, prop.z];
  const top: Vec3 = [prop.x, prop.y + prop.height, prop.z];
  const r = prop.footprintRadius;
  const [bx, by] = project(bottom, yaw, ELEV, zoom);
  const [, ty] = project(top, yaw, ELEV, zoom);
  const upXZ = Math.hypot(up[0], up[2]);
  const dirXZ = Math.hypot(dir[0], dir[2]);
  const box = {
    minX: bx - r * zoom,
    maxX: bx + r * zoom,
    minY: Math.min(by, ty) - r * upXZ * zoom,
    maxY: Math.max(by, ty) + r * upXZ * zoom,
  };
  const nearestDepth = Math.max(dot(bottom, dir), dot(top, dir)) + r * dirXZ;
  const hit = TREE_ORNAMENT_HIT_RADIUS;
  let covered = 0;
  for (const slot of slotsOfBand(CHRISTMAS_TREE, n)) {
    if (angleDiff(slot.angleDeg, yawDeg) > 90) continue;
    const w = treeCoordToWorld(CHRISTMAS_TREE, slot, n);
    const p: Vec3 = [w.x, w.y, w.z];
    const [sx, sy] = project(p, yaw, ELEV, zoom);
    // Box ∩ disc: nearest box point to the disc centre within the disc radius.
    const cx = Math.min(Math.max(sx, box.minX), box.maxX);
    const cy = Math.min(Math.max(sy, box.minY), box.maxY);
    const meets = Math.hypot(sx - cx, sy - cy) <= hit * zoom;
    if (meets && nearestDepth > dot(p, dir) - hit) covered += 1;
  }
  return covered;
}

const ANCHOR = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);

describe("gift-pile anchor projection (MFW-100)", () => {
  it("GA1 the reserved gift pile covers no newest-band slot at the default framing (yaw 0 and every 0.5°)", () => {
    for (const size of SIZES) {
      const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
      for (const n of [1, 2, 3, 12]) {
        expect(coveredSlots(ANCHOR, n, 0, zoom), `${size.width}×${size.height} N${n} yaw 0`).toBe(0);
        for (let step = 0; step < 720; step++) {
          const yaw = step / 2;
          const covered = coveredSlots(ANCHOR, n, yaw, zoom);
          if (covered !== 0) expect.fail(`${size.width}×${size.height} N${n} yaw ${yaw}°: ${covered} slot(s) covered`);
        }
      }
    }
  });

  it("GA2 control: a large prop further out covers at least one slot", () => {
    const big = trunkBasePropAnchor(CHRISTMAS_TREE, 2.5 - 0.5, { angleDeg: 0, footprintRadius: 0.5, height: 2 });
    expect(big.z).toBe(2.5);
    for (const size of SIZES) {
      const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
      expect(coveredSlots(big, 12, 0, zoom)).toBeGreaterThanOrEqual(1);
    }
  });

  it("GA3 the anchor has no band-count input and is identical for N = 1 and N = 12", () => {
    expect(trunkBasePropAnchor.length).toBe(3);
    const a = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
    // The anchor never reads the band count; prove the same call yields the same anchor before and after growth.
    const n1 = { ...a };
    const n12 = { ...trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION) };
    expect(n12).toEqual(n1);
    expect(n1).toEqual({ x: 0, y: CHRISTMAS_TREE.groundY, z: 0.75, footprintRadius: 0.5, height: 0.5 });
  });
});
