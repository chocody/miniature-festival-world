import { describe, expect, it } from "vitest";
import { CHRISTMAS_HANG_MESH_NAME, HANG_SLOT_USERDATA_KEY } from "../../src/config/events/christmas.hang.config";
import { CHRISTMAS_TREE } from "../../src/config/events/christmas.tree.config";
import { HANG_MOTION_PHASES } from "../../src/core/effects/treeHangMotion";
import { COORD_KEYS } from "../../src/core/coordinates/validateCoord";
import { tiersOfBand } from "../../src/core/world/growingTree";
import {
  CHRISTMAS_E2E_CROWN_TIER_COUNT,
  CHRISTMAS_E2E_HANG_KEYS,
  CHRISTMAS_E2E_HANG_MESH_NAME,
  CHRISTMAS_E2E_HANG_MOTION_PHASES,
  CHRISTMAS_E2E_HANG_SLOT_KEY,
  christmasE2eTiersOfBand,
} from "../e2e/fixtures/christmasHangFixtures";

describe("christmas hang e2e fixtures (MFW-107)", () => {
  it("HF1 each literal equals its app constant", () => {
    expect(CHRISTMAS_E2E_CROWN_TIER_COUNT).toBe(CHRISTMAS_TREE.crownTiers.length);
    expect([...CHRISTMAS_E2E_HANG_KEYS]).toEqual([...COORD_KEYS.CYLINDRICAL_SURFACE].sort());
    expect(CHRISTMAS_E2E_HANG_MESH_NAME).toBe(CHRISTMAS_HANG_MESH_NAME);
    expect(CHRISTMAS_E2E_HANG_SLOT_KEY).toBe(HANG_SLOT_USERDATA_KEY);
    for (const b of [1, 2, 3, 12]) expect(christmasE2eTiersOfBand(b)).toEqual([...tiersOfBand(CHRISTMAS_TREE, b)]);
  });

  it("HF2 the hang motion phases equal HANG_MOTION_PHASES (MFW-108)", () => {
    expect([...CHRISTMAS_E2E_HANG_MOTION_PHASES]).toEqual([...HANG_MOTION_PHASES]);
  });
});
