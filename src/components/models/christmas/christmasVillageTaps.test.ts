// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_PINE_PARTS, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import {
  CHIMNEY_SMOKE_LOOK,
  FALLING_LEAF_LOOK,
  HOUSE_CHIMNEY_TOP_LOCAL,
  MIN_TOUCH_TARGET_WORLD_RADIUS,
  TAP_PROXY_INRADIUS_RATIO,
} from "@/config/gimmicks.config";
import { FALLING_LEAF_SLOTS } from "@/config/performance.config";
import { VILLAGE_HOUSE_WINDOWS, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import { SCENE_OBJECT_NAMES } from "@/components/canvas3d/sceneObjectNames";
import { TREE_LEAF_PATH_STRIDE, buildHouseSmokeOrigins } from "@/components/canvas3d/effects/effectAnchors";
import { foliageBody } from "@/components/canvas3d/effects/propTapTargets";
import { CHRISTMAS_VILLAGE_LAYOUT as layout } from "./christmasVillageLayout";
import {
  CHRISTMAS_HOUSE_SMOKE_ORIGINS,
  CHRISTMAS_PINE_FOLIAGE,
  CHRISTMAS_PINE_LEAF_ANCHORS,
  CHRISTMAS_VILLAGE_TAP_TARGETS,
  CHRISTMAS_WINDOWS_PER_HOUSE,
} from "./christmasVillageTaps";

const groundY = CHRISTMAS_TREE.groundY;
const K = CHRISTMAS_VILLAGE.pineClumps.length;
const clumpGeometry = CHRISTMAS_PINE_PARTS.FULL.clump.geometry;
const LUMP = "lumpAmplitude" in clumpGeometry ? clumpGeometry.lumpAmplitude : 0;

describe("Christmas village tap anchors (MFW-114)", () => {
  it("VD1 36 houses, 44 pines (kind tree), 8 lamps in order; unique names; touch-sized proxies; centres on the layout", () => {
    const t = CHRISTMAS_VILLAGE_TAP_TARGETS;
    const H = CHRISTMAS_VILLAGE.houses.length;
    const P = CHRISTMAS_VILLAGE.pines.length;
    const L = CHRISTMAS_VILLAGE.lamps.length;
    expect([H, P, L]).toEqual([36, 44, 8]); // MFW-158 outer rings
    expect(t).toHaveLength(H + P + L);
    expect(Object.isFrozen(t)).toBe(true);
    const groups = [
      { kind: "house", from: 0, n: H },
      { kind: "tree", from: H, n: P },
      { kind: "lamp", from: H + P, n: L },
    ] as const;
    groups.forEach(({ kind, from, n }) => {
      for (let i = 0; i < n; i++) {
        const target = t[from + i];
        expect(target.kind).toBe(kind);
        expect(target.index).toBe(i);
        expect(target.name).toBe(`${SCENE_OBJECT_NAMES.propTapPrefix}${kind}-${i}`);
      }
    });
    expect(t[0].name).toBe("scene-prop-tap-house-0");
    expect(new Set(t.map((x) => x.name)).size).toBe(t.length);
    for (const x of t) expect(x.proxyRadius).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_WORLD_RADIUS / TAP_PROXY_INRADIUS_RATIO);
    for (let i = 0; i < H; i++) {
      expect(t[i].center.x).toBeCloseTo(layout.houses[i].position.x, 9);
      expect(t[i].center.z).toBeCloseTo(layout.houses[i].position.z, 9);
    }
    for (let i = 0; i < P; i++) {
      expect(t[H + i].center.x).toBeCloseTo(layout.pineTrunks[i].position.x, 9);
      expect(t[H + i].center.z).toBeCloseTo(layout.pineTrunks[i].position.z, 9);
    }
    for (let i = 0; i < L; i++) {
      const lamp = layout.lamps[i];
      const half = ((VILLAGE_LAMP_HEAD_PART.yOffset + VILLAGE_LAMP_HEAD_PART.geometry.radius) * lamp.scale) / 2;
      expect(t[H + P + i].center).toEqual({ x: lamp.position.x, y: groundY + half, z: lamp.position.z });
      expect(t[H + P + i].bodyRadius).toBe(half);
    }
  });

  it("VD2 pine foliage: K clumps per pine (owner floor(k / K)), one snow cap per pine; layout transforms; pivot at the ground", () => {
    const f = CHRISTMAS_PINE_FOLIAGE;
    const P = CHRISTMAS_VILLAGE.pines.length;
    expect(f.clumps).toHaveLength(P * K);
    expect(f.clumpOwners).toHaveLength(P * K);
    f.clumpOwners.forEach((o, k) => expect(o).toEqual({ kind: "tree", index: Math.floor(k / K) }));
    expect(f.snowCaps).toHaveLength(P);
    f.snowCapOwners.forEach((o, i) => expect(o).toEqual({ kind: "tree", index: i }));
    f.clumps.forEach((c, k) => {
      expect(c.position).toEqual(layout.pineClumps[k].position);
      expect(c.scale).toBe(layout.pineClumps[k].scale);
      expect(c.yawRad).toBe(layout.pineClumps[k].yawRad);
      expect(c.swayPivotY).toBe(groundY);
      expect(c.swayPhaseRad).toBe(0);
    });
    f.snowCaps.forEach((c, i) => {
      expect(c.position).toEqual(layout.pineSnowCaps[i].position);
      expect(c.scale).toBe(layout.pineSnowCaps[i].scale);
      expect(c.swayPivotY).toBe(groundY);
    });
  });

  it("VD3 smoke origins: the Loy house model's chimney through each house transform, above the house", () => {
    expect(CHRISTMAS_HOUSE_SMOKE_ORIGINS).toEqual(
      buildHouseSmokeOrigins(layout.houses, HOUSE_CHIMNEY_TOP_LOCAL, CHIMNEY_SMOKE_LOOK.originLiftY),
    );
    expect(CHRISTMAS_HOUSE_SMOKE_ORIGINS).toHaveLength(CHRISTMAS_VILLAGE.houses.length);
    CHRISTMAS_HOUSE_SMOKE_ORIGINS.forEach((o, i) => expect(o.y).toBeGreaterThan(layout.houses[i].position.y));
    expect(CHRISTMAS_WINDOWS_PER_HOUSE).toBe(VILLAGE_HOUSE_WINDOWS.length);
  });

  it("VD4 one leaf anchor per pine with FALLING_LEAF_SLOTS slots; leaves land on the snow; they spawn below the crown centre", () => {
    expect(CHRISTMAS_PINE_LEAF_ANCHORS).toHaveLength(CHRISTMAS_VILLAGE.pines.length);
    CHRISTMAS_PINE_LEAF_ANCHORS.forEach((a, i) => {
      expect(a.treeIndex).toBe(i);
      expect(a.slots).toBe(FALLING_LEAF_SLOTS);
      const crown = foliageBody(CHRISTMAS_PINE_FOLIAGE.clumps, CHRISTMAS_PINE_FOLIAGE.clumpOwners, "tree", i, LUMP, null)!;
      for (let k = 0; k < a.slots; k++) {
        const o = k * TREE_LEAF_PATH_STRIDE;
        expect(a.paths[o + 4]).toBeCloseTo(groundY + FALLING_LEAF_LOOK.restLiftY, 12);
        expect(a.paths[o + 1]).toBeLessThan(crown.center.y);
      }
    });
  });
});
