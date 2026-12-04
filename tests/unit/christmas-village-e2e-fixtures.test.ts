// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_VILLAGE_OBJECT_NAMES } from "../../src/components/models/christmas/christmasVillageLayout";
import { CHRISTMAS_PROP_IDS, CHRISTMAS_PROP_LODS } from "../../src/config/christmasPropModels.config";
import { parseOrnamentDesignGlb } from "../../src/core/customization/ornamentDesignGlb";
import { CHRISTMAS_E2E_PROP_TRIANGLES, CHRISTMAS_E2E_VILLAGE_NAMES } from "../e2e/fixtures/christmasVillageFixtures";

const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("christmas village e2e fixtures (MFW-105)", () => {
  it("VF1 every literal equals its app value; triangles are the parsed GLBs'", () => {
    for (const [key, value] of Object.entries(CHRISTMAS_E2E_VILLAGE_NAMES)) {
      expect(value, key).toBe(CHRISTMAS_VILLAGE_OBJECT_NAMES[key as keyof typeof CHRISTMAS_E2E_VILLAGE_NAMES]);
    }
    expect(Object.keys(CHRISTMAS_E2E_PROP_TRIANGLES).sort()).toEqual([...CHRISTMAS_PROP_IDS].sort());
    for (const id of CHRISTMAS_PROP_IDS) {
      for (const lod of CHRISTMAS_PROP_LODS) {
        const data = parseOrnamentDesignGlb(bufferOf(join(process.cwd(), "public/models/christmas", `${id}.${lod}.glb`)));
        expect(CHRISTMAS_E2E_PROP_TRIANGLES[id][lod], `${id}.${lod}`).toBe(data.indices.length / 3);
      }
    }
  });
});
