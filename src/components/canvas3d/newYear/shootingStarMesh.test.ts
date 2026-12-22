// @vitest-environment node
import { OrthographicCamera, Vector3, type Scene, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SHOOTING_STAR_LOOK as LOOK } from "@/config/events/newYear.shootingStar.config";
import { QUALITY_TIERS } from "@/config/performance.config";
import { createShootingStar } from "@/core/effects/shootingStar";
import { countTriangles } from "../geometry";
import { createShootingStarMesh, writeShootingStar } from "./shootingStarMesh";

const [WIDTH, HEIGHT] = [390, 844];
function flying() {
  const s = createShootingStar();
  Object.assign(s, { phase: "crossing", headU: 0.5, tailU: 0.25, glow: 0.5 });
  Object.assign(s.path, { x0: 100, y0: 200, dx: 200, dy: 40, bow: 10 });
  return s;
}

describe("shooting star mesh (MFW-176)", () => {
  it("SM1 one draw call per tier, and none while idle; the pinned triangles", () => {
    const triangles = QUALITY_TIERS.map((tier) => {
      const m = createShootingStarMesh(tier);
      expect(m.mesh.visible).toBe(false);
      expect(Array.isArray(m.mesh.material)).toBe(false);
      writeShootingStar(m, flying(), WIDTH, HEIGHT);
      expect(m.mesh.visible).toBe(true);
      expect(m.mesh.material.opacity).toBe(LOOK.opacity / 2);
      writeShootingStar(m, createShootingStar(), WIDTH, HEIGHT);
      expect(m.mesh.visible).toBe(false);
      const count = countTriangles(m.mesh.geometry);
      m.dispose();
      return [tier, count];
    });
    expect(Object.fromEntries(triangles)).toEqual({ HIGH: 180, MEDIUM: 136, LOW: 82 });
  });

  it("SM2 the head is drawn where it is tapped, whatever the camera shows; the tail lies behind it and is painted facing the camera", () => {
    const m = createShootingStarMesh("HIGH");
    const s = flying();
    writeShootingStar(m, s, WIDTH, HEIGHT);
    const camera = new OrthographicCamera(-WIDTH / 2, WIDTH / 2, HEIGHT / 2, -HEIGHT / 2, 0.1, 40);
    camera.position.set(3, 17, 9);
    camera.lookAt(1, 12, 0);
    camera.zoom = 41;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    m.mesh.onBeforeRender({} as WebGLRenderer, {} as Scene, camera, m.mesh.geometry, m.mesh.material, null as never);
    const px = (vertex: number) => {
      const v = new Vector3().fromBufferAttribute(m.positions, vertex).applyMatrix4(m.mesh.matrixWorld).project(camera);
      expect(Math.abs(v.z)).toBeLessThan(1);
      return { x: ((v.x + 1) / 2) * WIDTH, y: ((1 - v.y) / 2) * HEIGHT };
    };
    const head = px((m.tailSegments + 1) * 3);
    expect(head.x).toBeCloseTo(200, 2);
    expect(head.y).toBeCloseTo(210, 2); // 200 + 20 - the bow's 10
    const tailEnd = px(m.tailSegments * 3 + 1);
    expect(tailEnd.x).toBeCloseTo(150, 2);
    // Every triangle faces the camera (the material draws front faces only): counter-clockwise with y up.
    const index = m.mesh.geometry.getIndex()!;
    for (const dx of [200, -200]) {
      s.path.dx = dx;
      writeShootingStar(m, s, WIDTH, HEIGHT);
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(m.positions, index.getX(i + k)));
        expect(b.sub(a).cross(c.sub(a)).z).toBeGreaterThanOrEqual(-1e-3);
      }
    }
    m.dispose();
  });

  it("SM3 a larger view gets a larger star, up to a limit", () => {
    const m = createShootingStarMesh("LOW");
    const haloWidth = (w: number, h: number) => {
      writeShootingStar(m, flying(), w, h);
      const centre = (m.tailSegments + 1) * 3;
      return m.positions.getX(centre + 1 + 2 * m.headSegments) - m.positions.getX(centre);
    };
    const { radius } = LOOK.rings[2];
    expect(haloWidth(360, 640)).toBeCloseTo(radius, 3);
    expect(haloWidth(1440, 900)).toBeCloseTo(radius * (900 / LOOK.sizeAt), 3);
    expect(haloWidth(3840, 2160)).toBeCloseTo(radius * LOOK.sizeMax, 3);
    m.dispose();
  });
});
