// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_PROP_IDS, CHRISTMAS_PROP_LODS } from "@/config/christmasPropModels.config";
import { CHRISTMAS_GIFT_PILE_RESERVATION } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_PROP_MODEL_EXTENTS, CHRISTMAS_PROP_WORLD_SCALE } from "@/config/events/christmas.village.config";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";

/* MFW-105: the technical prop extents are the GLB maxima over both LODs, rounded up to 3 decimals. */
const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

function measured(id: string, lod: string) {
  const { positions } = parseOrnamentDesignGlb(bufferOf(join(process.cwd(), "public/models/christmas", `${id}.${lod}.glb`)));
  let halfHeight = 0;
  let horizontalRadius = 0;
  for (let i = 0; i < positions.length; i += 3) {
    halfHeight = Math.max(halfHeight, Math.abs(positions[i + 1]));
    horizontalRadius = Math.max(horizontalRadius, Math.hypot(positions[i], positions[i + 2]));
  }
  return { halfHeight, horizontalRadius };
}

describe("christmas village props (MFW-105)", () => {
  it("VP3 the extents bound every LOD and are within 0.001 of the larger one", () => {
    for (const id of CHRISTMAS_PROP_IDS) {
      const ext = CHRISTMAS_PROP_MODEL_EXTENTS[id];
      const all = CHRISTMAS_PROP_LODS.map((lod) => measured(id, lod));
      for (const m of all) {
        expect(m.halfHeight, id).toBeLessThanOrEqual(ext.halfHeight);
        expect(m.horizontalRadius, id).toBeLessThanOrEqual(ext.horizontalRadius);
      }
      expect(ext.halfHeight - Math.max(...all.map((m) => m.halfHeight)), id).toBeLessThan(0.001);
      expect(ext.horizontalRadius - Math.max(...all.map((m) => m.horizontalRadius)), id).toBeLessThan(0.001);
    }
  });

  it("VP4 the scaled gift pile fits the reservation", () => {
    const s = CHRISTMAS_PROP_WORLD_SCALE.gift_pile_01;
    expect(CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.horizontalRadius * s).toBeLessThanOrEqual(CHRISTMAS_GIFT_PILE_RESERVATION.footprintRadius);
    expect(2 * CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.halfHeight * s).toBeLessThanOrEqual(CHRISTMAS_GIFT_PILE_RESERVATION.height + 1e-12);
    expect(CHRISTMAS_GIFT_PILE_RESERVATION).toEqual({ angleDeg: 0, footprintRadius: 0.5, height: 0.5 });
  });
});
