// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SHELL_VIEW } from "../../src/config/events/newYear.scene.config";
import { NEW_YEAR_FIND_MY_VIEW, NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "../../src/config/events/newYear.camera.config";
import { NEW_YEAR_COPY } from "../../src/config/events/newYear.copy";
import { NEW_YEAR_SKY } from "../../src/config/events/newYear.sky.config";
import { SKY_STAR_WORLD_SCALE } from "../../src/config/events/newYear.stars.config";
import { MIN_TOUCH_TARGET_PX } from "../../src/config/customizer.config";
import { MY_CREATION_ID_PATTERN } from "../../src/config/myCreations.config";
import { STAR_IDS_USERDATA_KEY } from "../../src/components/canvas3d/newYear/newYearStarBatches";
import { skyFindMyPose } from "../../src/core/camera/skyFindMy";
import { skyRigMetrics } from "../../src/core/camera/skyRig";
import { getFramedCameraZoom } from "../../src/core/camera/viewportFraming";
import { skySlots } from "../../src/core/world/constellationSky";
import { skyStarSize } from "../../src/core/world/skyStars";
import {
  E2E_NEW_YEAR_STAR_IDS_KEY,
  NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X,
  NEW_YEAR_E2E_FIND_MY_EDGE_REST_SCALE,
  NEW_YEAR_E2E_FIND_MY_EDGE_SLOT,
  NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM,
  NEW_YEAR_E2E_FIND_MY_EDGE_ZONE,
  NEW_YEAR_E2E_FIND_MY_FOUND,
  NEW_YEAR_E2E_NAV_DOWN,
  NEW_YEAR_E2E_NAV_MIN_TARGET_PX,
  NEW_YEAR_E2E_NAV_UP,
} from "../e2e/fixtures/newYearFindMyFixtures";
import { NEW_YEAR_E2E_ZONE_COUNT, newYearE2eItemId } from "../e2e/fixtures/newYearFixtures";
import { NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH } from "../e2e/helpers/newYearSkyCamera";

describe("new year Find My e2e fixtures (MFW-144)", () => {
  it("NFE1 each mirrored literal equals its app constant", () => {
    expect(NEW_YEAR_E2E_NAV_UP).toBe(NEW_YEAR_COPY.zoneNav.vertical!.up);
    expect(NEW_YEAR_E2E_NAV_DOWN).toBe(NEW_YEAR_COPY.zoneNav.vertical!.down);
    expect(NEW_YEAR_E2E_FIND_MY_FOUND).toBe(NEW_YEAR_COPY.myCreations.found);
    expect(NEW_YEAR_E2E_NAV_MIN_TARGET_PX).toBe(MIN_TOUCH_TARGET_PX);
    expect(E2E_NEW_YEAR_STAR_IDS_KEY).toBe(STAR_IDS_USERDATA_KEY);
  });

  it("NFE2 the edge pan x is the pose of zone 2, slot 51, and needs a pan on a phone", () => {
    const m = skyRigMetrics(NEW_YEAR_SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);
    const coord = skySlots(NEW_YEAR_SKY)[NEW_YEAR_E2E_FIND_MY_EDGE_SLOT];
    const pose = skyFindMyPose(m, NEW_YEAR_SKY, NEW_YEAR_E2E_ZONE_COUNT, NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, coord);
    expect(Math.abs(pose.panX - NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X)).toBeLessThan(1e-12);
    expect(coord.u).toBe(147 / 4096);
    const zoom = getFramedCameraZoom({ width: 390, height: 844 }, NEW_YEAR_SHELL_VIEW.frameViewSize);
    expect(Math.abs(NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X) * zoom).toBeGreaterThan(390 / 2);
  });

  it("NFE4 (MFW-178) the edge star's own size: its rest scale and the zoom; it lies past the pan clamp", () => {
    const coord = skySlots(NEW_YEAR_SKY)[NEW_YEAR_E2E_FIND_MY_EDGE_SLOT];
    const size = skyStarSize(NEW_YEAR_SKY, NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, coord);
    expect(NEW_YEAR_E2E_FIND_MY_EDGE_REST_SCALE).toBe(Math.fround(SKY_STAR_WORLD_SCALE * size));
    expect(NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM).toBeCloseTo(NEW_YEAR_FIND_MY_VIEW.zoom / size, 8);
    expect(NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X).toBeLessThan(-NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH);
    const far = Math.max(...skySlots(NEW_YEAR_SKY).map((s) => Math.abs(s.u - 0.5)));
    expect(Math.abs(coord.u - 0.5)).toBe(far);
  });

  it("NFE3 the seeded id is a vault id", () => {
    expect(MY_CREATION_ID_PATTERN.test(newYearE2eItemId(NEW_YEAR_E2E_FIND_MY_EDGE_ZONE, NEW_YEAR_E2E_FIND_MY_EDGE_SLOT))).toBe(true);
  });
});
