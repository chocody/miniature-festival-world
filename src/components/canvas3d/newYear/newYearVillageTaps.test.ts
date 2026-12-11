// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { FALLING_LEAF_SLOTS } from "@/config/performance.config";
import { VILLAGE_HOUSE_WINDOWS } from "@/config/villageParts.config";
import { propTapProxyRadius } from "../effects/propTapTargets";
import { NEW_YEAR_PINE_CLUMP_TRANSFORMS, NEW_YEAR_VILLAGE_LAYOUT } from "./newYearVillageLayout";
import {
  NEW_YEAR_HOUSE_SMOKE_ORIGINS,
  NEW_YEAR_PINE_FOLIAGE,
  NEW_YEAR_PINE_LEAF_ANCHORS,
  NEW_YEAR_VILLAGE_TAP_TARGETS,
  NEW_YEAR_WINDOWS_PER_HOUSE,
} from "./newYearVillageTaps";

const L = NEW_YEAR_VILLAGE_LAYOUT;

describe("New Year village tap anchors (MFW-166)", () => {
  it("NYT1 one target per house, pine and lamp, in that order, with unique names; frozen", () => {
    const kinds = NEW_YEAR_VILLAGE_TAP_TARGETS.map((t) => t.kind);
    expect(kinds).toEqual([
      ...L.houses.map(() => "house"),
      ...L.pineTrunks.map(() => "tree"),
      ...L.lamps.map(() => "lamp"),
    ]);
    for (const kind of ["house", "tree", "lamp"] as const) {
      expect(NEW_YEAR_VILLAGE_TAP_TARGETS.filter((t) => t.kind === kind).map((t) => t.index)).toEqual(
        Array.from({ length: kinds.filter((k) => k === kind).length }, (_, i) => i),
      );
    }
    expect(new Set(NEW_YEAR_VILLAGE_TAP_TARGETS.map((t) => t.name)).size).toBe(NEW_YEAR_VILLAGE_TAP_TARGETS.length);
    expect(Object.isFrozen(NEW_YEAR_VILLAGE_TAP_TARGETS)).toBe(true);
  });

  it("NYT2 every target stands over its prop, above the ground, and covers a touch target", () => {
    const props = [...L.houses, ...L.pineTrunks, ...L.lamps];
    NEW_YEAR_VILLAGE_TAP_TARGETS.forEach((t, i) => {
      const p = props[i].position;
      expect(Math.hypot(t.center.x - p.x, t.center.z - p.z), t.name).toBeLessThan(0.5);
      expect(t.center.y, t.name).toBeGreaterThan(NEW_YEAR_PLAZA.groundY);
      expect(t.bodyRadius, t.name).toBeGreaterThan(0);
      expect(t.proxyRadius, t.name).toBe(propTapProxyRadius(t.bodyRadius)); // covers the touch target
    });
  });

  it("NYT3 the pine foliage: one instance per clump of the clump mesh, each owned by its pine", () => {
    expect(NEW_YEAR_PINE_FOLIAGE.clumps).toHaveLength(NEW_YEAR_PINE_CLUMP_TRANSFORMS.length);
    expect(NEW_YEAR_PINE_FOLIAGE.clumpOwners).toHaveLength(NEW_YEAR_PINE_CLUMP_TRANSFORMS.length);
    NEW_YEAR_PINE_FOLIAGE.clumps.forEach((c, k) => {
      const owner = NEW_YEAR_PINE_FOLIAGE.clumpOwners[k];
      expect(owner.kind).toBe("tree");
      const trunk = L.pineTrunks[owner.index].position;
      // A clump sits on its own pine's axis.
      expect(Math.hypot(c.position.x - trunk.x, c.position.z - trunk.z)).toBeLessThan(1e-9);
      expect(c.swayPivotY).toBe(trunk.y);
    });
    for (let i = 0; i < L.pineTrunks.length; i++) {
      expect(NEW_YEAR_PINE_FOLIAGE.clumpOwners.filter((o) => o.index === i).length).toBe(3);
    }
  });

  it("NYT4 one smoke origin per house above its roof; one leaf anchor per pine; windows per house = the house model", () => {
    expect(NEW_YEAR_HOUSE_SMOKE_ORIGINS).toHaveLength(L.houses.length);
    NEW_YEAR_HOUSE_SMOKE_ORIGINS.forEach((o, i) => expect(o.y).toBeGreaterThan(L.houses[i].position.y));
    expect(NEW_YEAR_PINE_LEAF_ANCHORS).toHaveLength(L.pineTrunks.length);
    for (const a of NEW_YEAR_PINE_LEAF_ANCHORS) expect(a.slots ?? FALLING_LEAF_SLOTS).toBeGreaterThan(0);
    expect(NEW_YEAR_WINDOWS_PER_HOUSE).toBe(VILLAGE_HOUSE_WINDOWS.length);
  });
});
