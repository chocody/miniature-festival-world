// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "../../src/config/events/christmas.tree.config";
import { KRATHONG_MARK_CUE } from "../../src/config/gimmicks.config";
import { slotsOfBand } from "../../src/core/world/growingTree";
import { ORNAMENT_IDS_USERDATA_KEY } from "../../src/components/canvas3d/christmas/christmasOrnamentBatches";
import {
  CHRISTMAS_E2E_FIND_MY_BAND,
  CHRISTMAS_E2E_FIND_MY_FOUND_TEXT,
  CHRISTMAS_E2E_FIND_MY_SIBLING_ID,
  CHRISTMAS_E2E_FIND_MY_SLOT_INDEX,
  CHRISTMAS_E2E_ORNAMENT_IDS_KEY,
  makeChristmasFindMyBandBody,
} from "../e2e/fixtures/christmasFindMyFixtures";
import { christmasE2eBandSlots } from "../e2e/fixtures/christmasOrnamentFixtures";
import { seededCreationId } from "../e2e/helpers/christmasNavigator";
import { E2E_KRATHONG_MARK_SCALE } from "../e2e/helpers/sceneProbe";

describe("christmas Find My e2e fixtures (MFW-111)", () => {
  it("FX1 each mirrored literal equals its app constant", () => {
    expect(CHRISTMAS_E2E_ORNAMENT_IDS_KEY).toBe(ORNAMENT_IDS_USERDATA_KEY);
    expect(CHRISTMAS_E2E_FIND_MY_FOUND_TEXT).toBe(CHRISTMAS_COPY.myCreations.found);
    expect(E2E_KRATHONG_MARK_SCALE).toBe(KRATHONG_MARK_CUE.scale);
  });

  it("FX2 the own ornament sits at 195° in band 2 (= slotsOfBand) and shares its design with the sibling", () => {
    const slot = christmasE2eBandSlots(CHRISTMAS_E2E_FIND_MY_BAND)[CHRISTMAS_E2E_FIND_MY_SLOT_INDEX];
    expect(slot.angleDeg).toBe(195);
    expect(slot).toEqual({ ...slotsOfBand(CHRISTMAS_TREE, CHRISTMAS_E2E_FIND_MY_BAND)[CHRISTMAS_E2E_FIND_MY_SLOT_INDEX] });
    const body = makeChristmasFindMyBandBody(CHRISTMAS_E2E_FIND_MY_BAND);
    const own = body.items[CHRISTMAS_E2E_FIND_MY_SLOT_INDEX];
    const sibling = body.items.find((x) => x.id === CHRISTMAS_E2E_FIND_MY_SIBLING_ID)!;
    expect(own.id).toBe(seededCreationId(CHRISTMAS_E2E_FIND_MY_BAND));
    expect(own.coord).toEqual(slot);
    expect(sibling).toBeDefined();
    expect(own.appearance).toEqual(sibling.appearance);
    // Other bands are untouched.
    expect(makeChristmasFindMyBandBody(3).items.some((x) => x.id === own.id)).toBe(false);
  });
});
