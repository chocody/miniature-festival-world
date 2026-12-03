// @vitest-environment node
import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { projectOrnamentAnchor } from "./ornamentBubbleProjection";

const RECT = { left: 10, top: 20, width: 400, height: 800 };
const ZOOM = 30;

function camera(): OrthographicCamera {
  const c = new OrthographicCamera(-RECT.width / 2, RECT.width / 2, RECT.height / 2, -RECT.height / 2, 0.1, 100);
  c.zoom = ZOOM;
  c.updateProjectionMatrix();
  return c; // at the origin, looking down -Z
}

describe("projectOrnamentAnchor (MFW-112)", () => {
  it("BP1 a point on the camera axis, lift 0 → the rect centre", () => {
    const out = projectOrnamentAnchor(new Vector3(0, 0, -10), 0, camera(), RECT, { x: 0, y: 0 });
    expect(out.x).toBeCloseTo(RECT.left + RECT.width / 2, 6);
    expect(out.y).toBeCloseTo(RECT.top + RECT.height / 2, 6);
  });

  it("BP2 lift L moves the point up by L × zoom px, x unchanged", () => {
    const base = projectOrnamentAnchor(new Vector3(1, 2, -10), 0, camera(), RECT, { x: 0, y: 0 });
    const lifted = projectOrnamentAnchor(new Vector3(1, 2, -10), 0.6, camera(), RECT, { x: 0, y: 0 });
    expect(lifted.x).toBeCloseTo(base.x, 6);
    expect(base.y - lifted.y).toBeCloseTo(0.6 * ZOOM, 4);
  });

  it("BP3 returns the same out object", () => {
    const out = { x: 0, y: 0 };
    expect(projectOrnamentAnchor(new Vector3(0, 0, -10), 0, camera(), RECT, out)).toBe(out);
  });
});
