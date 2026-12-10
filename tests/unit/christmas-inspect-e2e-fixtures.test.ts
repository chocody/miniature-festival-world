// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_FRAME_VIEW_SIZE } from "../../src/config/events/christmas.camera.config";
import { TREE_ORNAMENT_HIT_RADIUS } from "../../src/config/events/christmas.tree.config";
import { MY_CREATION_ID_PATTERN } from "../../src/config/myCreations.config";
import { DEVICE_OWNER_TOKEN_STORAGE_KEY, MY_CREATIONS_STORAGE_KEY } from "../../src/config/ownership.config";
import { DISPLAY_NAME_FALLBACK } from "../../src/config/wish.config";
import { getFramedCameraZoom } from "../../src/core/camera/viewportFraming";
import { ORNAMENT_IDS_USERDATA_KEY } from "../../src/components/canvas3d/christmas/christmasOrnamentBatches";
import { OWNER_WISH_REVEAL_PATH } from "../../src/services/api/ownerWishRevealTypes";
import { toClientPublicCreation } from "../../src/services/api/zoneClient";
import {
  CHRISTMAS_E2E_DISPLAY_NAME_FALLBACK,
  CHRISTMAS_E2E_INSPECT_DIALOG_TITLE,
  CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY,
  CHRISTMAS_E2E_ORNAMENT_IDS_KEY,
  CHRISTMAS_E2E_ORNAMENT_TAP_SEPARATION_PX,
  CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY,
  CHRISTMAS_E2E_PRIVATE_WISH_PATH,
  CHRISTMAS_E2E_REVEAL_LABEL,
  christmasInspectItemId,
  christmasInspectWish,
  makeChristmasInspectBandBody,
} from "../e2e/fixtures/christmasInspectFixtures";
import { makeChristmasFullBandBody } from "../e2e/fixtures/christmasOrnamentFixtures";

describe("christmas inspect e2e fixtures (MFW-112)", () => {
  it("FX1 each mirrored literal equals its app constant", () => {
    expect(CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY).toBe(MY_CREATIONS_STORAGE_KEY);
    expect(CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY).toBe(DEVICE_OWNER_TOKEN_STORAGE_KEY);
    expect(CHRISTMAS_E2E_PRIVATE_WISH_PATH).toBe(OWNER_WISH_REVEAL_PATH);
    expect(CHRISTMAS_E2E_ORNAMENT_IDS_KEY).toBe(ORNAMENT_IDS_USERDATA_KEY);
    expect(CHRISTMAS_E2E_INSPECT_DIALOG_TITLE).toBe(CHRISTMAS_COPY.inspect.dialogTitle);
    expect(CHRISTMAS_E2E_REVEAL_LABEL).toBe(CHRISTMAS_COPY.ownerWish.reveal);
    expect(CHRISTMAS_E2E_DISPLAY_NAME_FALLBACK).toBe(DISPLAY_NAME_FALLBACK);
    const zoom = getFramedCameraZoom({ width: 390, height: 844 }, CHRISTMAS_FRAME_VIEW_SIZE);
    expect(CHRISTMAS_E2E_ORNAMENT_TAP_SEPARATION_PX).toBe(Math.round(2 * TREE_ORNAMENT_HIT_RADIUS * zoom));
  });

  it("FX2 item ids are lowercase uuids, unique over 12 bands; the body is the full band with open wishes", () => {
    const seen = new Set<string>();
    for (let band = 1; band <= 12; band++) {
      const body = makeChristmasInspectBandBody(band);
      const full = makeChristmasFullBandBody(band);
      expect(body.items).toHaveLength(full.items.length);
      body.items.forEach((item, i) => {
        const id = item.id as string;
        expect(id).toMatch(MY_CREATION_ID_PATTERN);
        expect(id).toBe(christmasInspectItemId(band, i));
        expect(seen.has(id)).toBe(false);
        seen.add(id);
        expect(item.publicWishText).toBe(christmasInspectWish(i));
        expect({ ...item, id: full.items[i].id, publicWishText: null }).toEqual(full.items[i]);
        expect(toClientPublicCreation(item, "christmas", band)).not.toBeNull();
      });
    }
  });

  it("FX3 ids in closedIds are served with a closed wish", () => {
    const closed = christmasInspectItemId(12, 3);
    const body = makeChristmasInspectBandBody(12, new Set([closed]));
    expect(body.items.find((x) => x.id === closed)?.publicWishText).toBeNull();
    expect(body.items.filter((x) => x.publicWishText === null)).toHaveLength(1);
  });
});
