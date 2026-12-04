// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_CAMERA_ELEVATION_DEG, CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_TREE, TREE_ORNAMENT_HIT_RADIUS } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_PROP_MODEL_EXTENTS, CHRISTMAS_PROP_WORLD_SCALE, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { slotsOfBand, treeCoordToWorld } from "@/core/world/growingTree";
import { ringVillagers } from "@/core/world/ringVillage";
import { villageFootprints, type Footprint } from "./__fixtures__/villageFootprints";
import { CHRISTMAS_GIFT_PILE_TRANSFORM } from "./christmasVillageLayout";

/*
 * MFW-105: the village never hides a newest-band ornament slot from a tap. Pure orthographic projection; coveredSlots and its helpers
 * are copied from src/core/world/growingTreeLayout.giftPile.test.ts (yaw ψ, elevation φ, the camera along
 * (sin ψ cos φ, sin φ, cos ψ cos φ)); every footprint is a vertical cylinder.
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
function coveredSlots(prop: Footprint, n: number, yawDeg: number, zoom: number): number {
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

const HIGH_VILLAGERS = ringVillagers(CHRISTMAS_VILLAGE, CHRISTMAS_TREE.groundY, CHRISTMAS_VILLAGE.villagers.length).bodies;
const FOOTPRINTS = villageFootprints(HIGH_VILLAGERS);

describe("christmas village projection (MFW-105)", () => {
  it("VL4 no village footprint (HIGH villagers) and neither prop covers a newest-band slot, every 15° of yaw", () => {
    const failures: string[] = [];
    for (const size of SIZES) {
      const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
      for (const n of [1, 3, 12]) {
        for (let yaw = 0; yaw < 360; yaw += 15) {
          FOOTPRINTS.forEach((f, i) => {
            const covered = coveredSlots(f, n, yaw, zoom);
            if (covered !== 0) failures.push(`${size.width}×${size.height} N${n} yaw ${yaw}° ${f.kind}#${i}: ${covered}`);
          });
        }
      }
    }
    expect(failures).toEqual([]);
    expect(FOOTPRINTS.filter((f) => f.kind === "snowman_01")).toHaveLength(2);
    expect(FOOTPRINTS.filter((f) => f.kind === "gift_pile_01")).toHaveLength(1);
  });

  it("VL4b control: a tall footprint in front of the tree covers slots", () => {
    const big: Footprint = { kind: "house", x: 0, y: 0, z: 3.5, footprintRadius: 0.6, height: 3 };
    for (const size of SIZES) expect(coveredSlots(big, 12, 0, getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE))).toBeGreaterThan(0);
  });

  it("VL5 at the default framing the gift pile's front foot is seen under the lowest tier, its front top is not", () => {
    const s = CHRISTMAS_PROP_WORLD_SCALE.gift_pile_01;
    const zFront = CHRISTMAS_GIFT_PILE_TRANSFORM.position.z + CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.horizontalRadius * s;
    const tanPhi = Math.tan(CHRISTMAS_CAMERA_ELEVATION_DEG * DEG);
    const skirtBottomY = CHRISTMAS_TREE.groundY + CHRISTMAS_TREE.trunkHeight;
    const r = CHRISTMAS_TREE.skirtTier.bottomRadius;
    expect(r).toBeGreaterThan(zFront);
    const heightAtSkirtEdge = (y: number) => y + (r - zFront) * tanPhi;
    expect(heightAtSkirtEdge(CHRISTMAS_TREE.groundY)).toBeLessThan(skirtBottomY);
    const top = CHRISTMAS_TREE.groundY + 2 * CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.halfHeight * s;
    expect(heightAtSkirtEdge(top)).toBeGreaterThanOrEqual(skirtBottomY);
  });
});
