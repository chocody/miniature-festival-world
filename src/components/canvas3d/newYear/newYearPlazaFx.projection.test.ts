// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import { TAP_PROXY_INRADIUS_RATIO } from "@/config/gimmicks.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { NEW_YEAR_SHELL_POSE } from "./newYearCamera";
import { NEW_YEAR_LAUNCHPAD_TAP_TARGETS, NEW_YEAR_SCULPTURE_TAP_TARGET } from "./newYearPlazaFx";

/*
 * MFW-149: the pad and sculpture tap proxies at the SHELL framing (the sky rig's default view). Pure orthographic projection, copied
 * from christmasPlaza.projection.test.ts with yaw 0: screen = zoom·(x − tx, (y − ty)·cos φ − (z − tz)·sin φ), px from the viewport
 * centre (y up).
 */
type Size = { readonly width: number; readonly height: number };
type Vec3 = { readonly x: number; readonly y: number; readonly z: number };
const PHI = (NEW_YEAR_SHELL_POSE.elevationDeg * Math.PI) / 180;
const [TX, TY, TZ] = NEW_YEAR_SHELL_POSE.target;
const PHONE_S: Size = { width: 360, height: 640 };
const PHONE: Size = { width: 390, height: 844 };
const DESKTOP: Size = { width: 1440, height: 900 };

const zoomOf = (size: Size) => getFramedCameraZoom(size, NEW_YEAR_SHELL_POSE.frameViewSize);
function screenOf(p: Vec3, size: Size): readonly [number, number] {
  const zoom = zoomOf(size);
  return [zoom * (p.x - TX), zoom * ((p.y - TY) * Math.cos(PHI) - (p.z - TZ) * Math.sin(PHI))];
}
const inView = ([sx, sy]: readonly [number, number], size: Size, margin = 0) =>
  Math.abs(sx) + margin <= size.width / 2 && Math.abs(sy) + margin <= size.height / 2;
/** On-screen radius (px) of a pad proxy's inscribed sphere. */
const padDiscPx = (size: Size, i: number) => zoomOf(size) * NEW_YEAR_LAUNCHPAD_TAP_TARGETS[i].scale[0] * TAP_PROXY_INRADIUS_RATIO;

describe("New Year plaza fx projection (MFW-149)", () => {
  it("PFP1 on phones each pad's touch disc is ≥ MIN_TOUCH_TARGET_PX and wholly in view; on desktop each pad centre is in view", () => {
    for (const size of [PHONE_S, PHONE]) {
      NEW_YEAR_LAUNCHPAD_TAP_TARGETS.forEach((t, i) => {
        const r = padDiscPx(size, i);
        const s = screenOf(t.center, size);
        expect(2 * r, `${size.width} pad ${i}`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
        expect(inView(s, size, r), `${size.width} pad ${i} at ${s.join(",")}`).toBe(true);
      });
    }
    NEW_YEAR_LAUNCHPAD_TAP_TARGETS.forEach((t, i) => {
      expect(inView(screenOf(t.center, DESKTOP), DESKTOP), `desktop pad ${i}`).toBe(true);
    });
  });

  it("PFP2 no two pad touch discs overlap on screen", () => {
    for (const size of [PHONE_S, PHONE, DESKTOP]) {
      const pts = NEW_YEAR_LAUNCHPAD_TAP_TARGETS.map((t) => screenOf(t.center, size));
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
          expect(d, `${size.width} pads ${i}/${j}`).toBeGreaterThanOrEqual(padDiscPx(size, i) + padDiscPx(size, j));
        }
      }
    }
  });

  it("PFP3 the sculpture box projects ≥ MIN_TOUCH_TARGET_PX wide and high, its centre in view", () => {
    const [w, h, d] = NEW_YEAR_SCULPTURE_TAP_TARGET.scale;
    for (const size of [PHONE_S, PHONE, DESKTOP]) {
      const zoom = zoomOf(size);
      expect(zoom * w, `${size.width} width`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
      expect(zoom * (h * Math.cos(PHI) + d * Math.sin(PHI)), `${size.width} height`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
      expect(inView(screenOf(NEW_YEAR_SCULPTURE_TAP_TARGET.center, size), size), `${size.width} centre`).toBe(true);
    }
  });
});
