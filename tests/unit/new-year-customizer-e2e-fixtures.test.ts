// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_HERO_OBJECT_NAME, NEW_YEAR_SCENE_CANVAS_LABEL } from "../../src/components/canvas3d/newYear/newYearHero";
import { SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/sceneObjectNames";
import { STAR_DESIGN_USERDATA_KEY } from "../../src/components/models/newYear/StarModel";
import { STAR_DESIGN_LABELS } from "../../src/config/customizer.config";
import { newYearConfig } from "../../src/config/events/newYear.config";
import { NEW_YEAR_COPY } from "../../src/config/events/newYear.copy";
import { NEW_YEAR_HERO } from "../../src/config/events/newYear.hero.config";
import { STAR_DESIGN_IDS } from "../../src/config/starDesigns.config";
import { starDesignUrl } from "../../src/config/starModels.config";
import { ZONE_ITEM_CAP } from "../../src/config/world.config";
import {
  E2E_CLASSIC_FULL_URL,
  E2E_NEW_YEAR_BAND_LIMIT,
  E2E_NEW_YEAR_EVENT_ID,
  E2E_NEW_YEAR_HERO_BASE_SCALE,
  E2E_NEW_YEAR_HERO_OBJECT_NAME,
  E2E_NEW_YEAR_ROTATE_RIGHT_LABEL,
  E2E_NEW_YEAR_SCENE_CANVAS_LABEL,
  E2E_NEW_YEAR_START_CREATE_LABEL,
  E2E_NEW_YEAR_ZOOM_IN_LABEL,
  E2E_STAR_BODY_NAME,
  E2E_STAR_DESIGN_IDS,
  E2E_STAR_DESIGN_LABELS,
  E2E_STAR_GROUP_LABEL,
  E2E_STAR_USERDATA_KEY,
} from "../e2e/fixtures/newYearCustomizerFixtures";

describe("new year customizer e2e fixtures (MFW-140)", () => {
  it("FX1 every literal equals its app source", () => {
    expect(E2E_NEW_YEAR_EVENT_ID).toBe(newYearConfig.id);
    expect([...E2E_STAR_DESIGN_IDS]).toEqual([...STAR_DESIGN_IDS]);
    expect(E2E_STAR_DESIGN_LABELS).toEqual(STAR_DESIGN_LABELS);
    expect(E2E_STAR_GROUP_LABEL).toBe(NEW_YEAR_COPY.customizer.designGroupLabel);
    expect(E2E_NEW_YEAR_ROTATE_RIGHT_LABEL).toBe(NEW_YEAR_COPY.customizer.rotateRight);
    expect(E2E_NEW_YEAR_ZOOM_IN_LABEL).toBe(NEW_YEAR_COPY.customizer.zoomIn);
    expect(E2E_NEW_YEAR_START_CREATE_LABEL).toBe(NEW_YEAR_COPY.create.start);
    expect(E2E_NEW_YEAR_HERO_OBJECT_NAME).toBe(NEW_YEAR_HERO_OBJECT_NAME);
    expect(E2E_STAR_BODY_NAME).toBe(SCENE_OBJECT_NAMES.starDesignBody);
    expect(E2E_STAR_USERDATA_KEY).toBe(STAR_DESIGN_USERDATA_KEY);
    expect(E2E_NEW_YEAR_HERO_BASE_SCALE).toBe(NEW_YEAR_HERO.baseScale);
    expect(E2E_CLASSIC_FULL_URL).toBe(starDesignUrl("star_classic_01", "full"));
    expect(E2E_NEW_YEAR_SCENE_CANVAS_LABEL).toBe(NEW_YEAR_SCENE_CANVAS_LABEL);
    expect(E2E_NEW_YEAR_BAND_LIMIT).toBe(ZONE_ITEM_CAP);
  });
});
