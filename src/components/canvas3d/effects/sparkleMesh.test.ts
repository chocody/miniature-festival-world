import { describe, expect, it } from "vitest";
import { Color } from "three";
import { NEW_YEAR_STAR_SPARKLE_LOOK, NEW_YEAR_STAR_SPARKLE_MATERIAL } from "@/config/events/newYear.flight.config";
import { createObjectPoolManager } from "@/core/effects/objectPoolManager";
import { EFFECT_POOL_CAPS } from "@/config/performance.config";
import { createSparkleMesh, disposeSparkleMesh, writeSparkleInstances } from "./sparkleMesh";

describe("sparkleMesh (MFW-142)", () => {
  const make = () => createSparkleMesh(2, 4, "test-sparkle", NEW_YEAR_STAR_SPARKLE_MATERIAL);

  it("SFL7 capacity is bursts x particles; name and colour come from the arguments; hidden and empty", () => {
    const s = make();
    expect(s.mesh.instanceMatrix.count).toBe(8);
    expect(s.mesh.name).toBe("test-sparkle");
    expect(s.mesh.material.color.getHex()).toBe(new Color(NEW_YEAR_STAR_SPARKLE_MATERIAL.color).getHex());
    expect(s.mesh.visible).toBe(false);
    expect(s.mesh.count).toBe(0);
    expect(s.directions.length).toBe(12);
    expect(() => createSparkleMesh(0, 4, "x", NEW_YEAR_STAR_SPARKLE_MATERIAL)).toThrow(RangeError);
  });

  it("SFL7 the writer draws live bursts and releases aged ones", () => {
    const s = make();
    const pool = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH).sparkle;
    const e = pool.acquire(0);
    e.state.x = 1;
    const life = NEW_YEAR_STAR_SPARKLE_LOOK.durationMs;
    expect(writeSparkleInstances(s, pool, 1, false, NEW_YEAR_STAR_SPARKLE_LOOK)).toBe(1);
    expect(s.mesh.visible).toBe(true);
    expect(s.mesh.count).toBeGreaterThan(0);
    expect(writeSparkleInstances(s, pool, life, false, NEW_YEAR_STAR_SPARKLE_LOOK)).toBe(0);
    expect(e.active).toBe(false);
    expect(s.mesh.visible).toBe(false);
    expect(s.mesh.count).toBe(0);
  });

  it("SFL7 dispose frees the geometry, the material and the mesh", () => {
    const s = make();
    const counts = { geometry: 0, material: 0, mesh: 0 };
    s.mesh.geometry.addEventListener("dispose", () => (counts.geometry += 1));
    (s.mesh.material as unknown as { addEventListener: (t: "dispose", f: () => void) => void }).addEventListener("dispose", () => (counts.material += 1));
    s.mesh.addEventListener("dispose", () => (counts.mesh += 1));
    disposeSparkleMesh(s);
    expect(counts).toEqual({ geometry: 1, material: 1, mesh: 1 });
  });
});
