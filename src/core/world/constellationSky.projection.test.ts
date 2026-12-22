// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  NEW_YEAR_SKY,
  NEW_YEAR_SKY_CAMERA_ELEVATION_DEG,
  NEW_YEAR_SKY_FRAME_VIEW_SIZE,
  SKY_STAR_HIT_RADIUS,
} from "@/config/events/newYear.sky.config";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import type { WorldVec3 } from "@/core/coordinates/types";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { SKY_SLOT_TABLE_V1 } from "../../../tests/unit/fixtures/skySlotsV1";
import { freeSkySlots, skyCoordToWorld, skySlotKey, skySlots } from "./constellationSky";

/*
 * Pure orthographic projection (no three), copied from growingTree.projection.test.ts: yaw ψ, elevation φ, focus at the
 * origin (translation-invariant). The camera sits along (sin ψ cos φ, sin φ, cos ψ cos φ).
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

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
] as const;
const YAW = 0;
const ELEV = NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * DEG;
const SLOTS = skySlots(NEW_YEAR_SKY);

interface Star {
  readonly label: string;
  readonly world: Vec3;
}
function starsOf(n: number, zoneCount: number): Star[] {
  return SLOTS.map((s) => {
    const w: WorldVec3 = skyCoordToWorld(NEW_YEAR_SKY, s, n, zoneCount);
    return { label: `zone ${n}/${zoneCount} ${skySlotKey(s)}`, world: [w.x, w.y, w.z] as Vec3 };
  });
}

/** Fails with the size, both stars and the px distance when any pair is closer than MIN_TOUCH_TARGET_PX. */
function assertTapSeparated(stars: readonly Star[], size: (typeof SIZES)[number]): number {
  const zoom = getFramedCameraZoom(size, NEW_YEAR_SKY_FRAME_VIEW_SIZE);
  const screen = stars.map((s) => project(s.world, YAW, ELEV, zoom));
  let min = Number.POSITIVE_INFINITY;
  let pair: readonly [number, number] = [-1, -1];
  for (let a = 0; a < screen.length; a++) {
    for (let b = a + 1; b < screen.length; b++) {
      const d = Math.hypot(screen[a][0] - screen[b][0], screen[a][1] - screen[b][1]);
      if (d < min) {
        min = d;
        pair = [a, b];
      }
    }
  }
  if (min < MIN_TOUCH_TARGET_PX) {
    expect.fail(
      `${size.width}×${size.height}: ${stars[pair[0]].label} and ${stars[pair[1]].label} ` +
        `are ${min.toFixed(2)} px apart (< ${MIN_TOUCH_TARGET_PX})`,
    );
  }
  return min;
}

describe("constellation sky tap separation at the DRAFT New Year framing (MFW-129)", () => {
  it("SP1 projection helper sanity", () => {
    expect(project([1, 0, 0], 0, 0, 1)).toEqual([1, 0]);
    expect(project([0, 1, 0], 0, 0, 1)).toEqual([0, 1]);
    const [x, y] = project([0, 0, 1], 0, 0, 1);
    expect([x + 0, y + 0]).toEqual([0, 0]);
    const { right, up, dir } = basis(30 * DEG, 20 * DEG);
    for (const [a, b, want] of [
      [right, right, 1],
      [up, up, 1],
      [dir, dir, 1],
      [right, up, 0],
      [right, dir, 0],
      [up, dir, 0],
    ] as const) {
      expect(Math.abs(dot(a, b) - want)).toBeLessThanOrEqual(1e-12);
    }
  });

  it("SP2 framed zooms", () => {
    expect(getFramedCameraZoom(SIZES[0], NEW_YEAR_SKY_FRAME_VIEW_SIZE)).toBeCloseTo(390 / 5, 9);
    expect(getFramedCameraZoom(SIZES[1], NEW_YEAR_SKY_FRAME_VIEW_SIZE)).toBeCloseTo(360 / 5, 9);
  });

  it("SP3 every slot pair within a zone is ≥ MIN_TOUCH_TARGET_PX apart on screen", () => {
    const zones = [
      [1, 1],
      [1, 7],
      [7, 7],
    ] as const;
    for (const size of SIZES) {
      for (const [n, zoneCount] of zones) assertTapSeparated(starsOf(n, zoneCount), size);
    }
  });

  it("SP4 every pair across the boundary of zones 1 and 2 of N = 2 is ≥ MIN_TOUCH_TARGET_PX apart", () => {
    const stars = [...starsOf(1, 2), ...starsOf(2, 2)];
    expect(stars.length).toBe(112);
    for (const size of SIZES) assertTapSeparated(stars, size);
  });

  it("SP6 (MFW-178) a star of the old slot table and every slot still free beside it, in its zone and the zones around, are ≥ MIN_TOUCH_TARGET_PX apart", () => {
    const at = (c: PlanarZoneCoord, zone: number) => {
      const w = skyCoordToWorld(NEW_YEAR_SKY, c, zone, 3);
      return project([w.x, w.y, w.z], YAW, ELEV, getFramedCameraZoom(SIZES[1], NEW_YEAR_SKY_FRAME_VIEW_SIZE));
    };
    for (const [uq, vq] of SKY_SLOT_TABLE_V1) {
      const old: PlanarZoneCoord = { mode: "PLANAR_ZONE", u: uq / 4096, v: vq / 4096 };
      const [x, y] = at(old, 2);
      for (const [zone, slots] of [[1, SLOTS], [2, freeSkySlots(NEW_YEAR_SKY, [old])], [3, SLOTS]] as const) {
        for (const s of slots) {
          const [sx, sy] = at(s, zone);
          expect(Math.hypot(sx - x, sy - y), `${skySlotKey(old)} zone ${zone} ${skySlotKey(s)}`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
        }
      }
    }
  });

  it("SP5 the star hit radius covers half a touch target", () => {
    for (const size of SIZES) {
      const zoom = getFramedCameraZoom(size, NEW_YEAR_SKY_FRAME_VIEW_SIZE);
      expect(SKY_STAR_HIT_RADIUS * zoom, `${size.width}×${size.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX / 2);
    }
  });
});
