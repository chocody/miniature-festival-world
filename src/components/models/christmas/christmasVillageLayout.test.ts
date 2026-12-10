// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GIFT_PILE_ANCHOR_POSITION } from "@/components/canvas3d/christmas/ChristmasTreeScene";
import { CHRISTMAS_PLAZA } from "@/config/events/christmas.look.config";
import { CHRISTMAS_SNOW_GROUND } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_PROP_WORLD_SCALE, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import { ringVillagers } from "@/core/world/ringVillage";
import { villageFootprints, type Footprint } from "./__fixtures__/villageFootprints";
import { CHRISTMAS_GIFT_PILE_TRANSFORM, CHRISTMAS_PROP_TRANSFORMS, CHRISTMAS_VILLAGE_LAYOUT } from "./christmasVillageLayout";

const HIGH_VILLAGERS = ringVillagers(CHRISTMAS_VILLAGE, CHRISTMAS_TREE.groundY, CHRISTMAS_VILLAGE.villagers.length).bodies;
const ALL = villageFootprints(HIGH_VILLAGERS);
const dist = (f: Footprint) => Math.hypot(f.x, f.z);

describe("christmas village layout (MFW-105)", () => {
  it("VL1 houses, pines, lamps and snowmen lie outside the plaza; villagers on the ring path; all on the snow ground", () => {
    const outside = ALL.filter((f) => ["house", "pine", "lamp", "snowman_01"].includes(f.kind));
    expect(outside).toHaveLength(CHRISTMAS_VILLAGE.houses.length + CHRISTMAS_VILLAGE.pines.length + 8 + 2); // 36 + 44 + 8 + 2 (MFW-158)
    for (const f of outside) {
      expect(dist(f) - f.footprintRadius, `${f.kind} inner edge`).toBeGreaterThan(CHRISTMAS_PLAZA.radius);
    }
    const villagers = ALL.filter((f) => f.kind === "villager");
    expect(villagers).toHaveLength(6);
    for (const f of villagers) {
      expect(dist(f)).toBeGreaterThanOrEqual(CHRISTMAS_PLAZA.radius - CHRISTMAS_PLAZA.ringPath.width);
      expect(dist(f)).toBeLessThanOrEqual(CHRISTMAS_PLAZA.radius);
    }
    for (const f of ALL) expect(dist(f) + f.footprintRadius, `${f.kind} outer edge`).toBeLessThan(CHRISTMAS_SNOW_GROUND.radius);
    for (const f of ALL) expect(f.y).toBe(CHRISTMAS_TREE.groundY);
  });

  it("VL2 no two footprints overlap", () => {
    for (let i = 0; i < ALL.length; i++) {
      for (let j = i + 1; j < ALL.length; j++) {
        const a = ALL[i];
        const b = ALL[j];
        const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.footprintRadius - b.footprintRadius;
        if (!(gap > 0)) expect.fail(`${a.kind}#${i} overlaps ${b.kind}#${j} (gap ${gap.toFixed(3)})`);
      }
    }
  });

  it("VL3 the gift pile stands in the trunk-base anchor, yaw 0, at the gift scale; the snowmen are the layout's", () => {
    const g = CHRISTMAS_GIFT_PILE_TRANSFORM;
    expect([g.position.x, g.position.y, g.position.z]).toEqual([...GIFT_PILE_ANCHOR_POSITION]);
    expect(g.yawRad).toBe(0);
    expect(g.scale).toBe(CHRISTMAS_PROP_WORLD_SCALE.gift_pile_01);
    expect(CHRISTMAS_PROP_TRANSFORMS.gift_pile_01).toEqual([g]);
    expect(CHRISTMAS_PROP_TRANSFORMS.snowman_01).toBe(CHRISTMAS_VILLAGE_LAYOUT.snowmen);
    expect(CHRISTMAS_PROP_TRANSFORMS.snowman_01).toHaveLength(2);
  });
});
