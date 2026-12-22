// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_STAR_TIERS, SKY_STAR_WORLD_SCALE } from "../../src/config/events/newYear.stars.config";
import { NEW_YEAR_SKY } from "../../src/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_RENDER_BUDGETS } from "../../src/config/performance.config";
import { STAR_DESIGN_IDS } from "../../src/config/starDesigns.config";
import {
  NEW_YEAR_STARS_GROUP_NAME,
  newYearStarBatchName,
  STAR_LOD_USERDATA_KEY,
  STAR_SOURCE_USERDATA_KEY,
  STAR_ZONES_USERDATA_KEY,
} from "../../src/components/canvas3d/newYear/newYearStarBatches";
import { skyStarSize, skyStarZones } from "../../src/core/world/skyStars";
import { E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS } from "../e2e/fixtures/newYearSceneFixtures";
import {
  E2E_NEW_YEAR_ALL_ZONES,
  E2E_NEW_YEAR_STAR_BATCH_PREFIX,
  E2E_NEW_YEAR_STAR_LOD_KEY,
  E2E_NEW_YEAR_STAR_REST_SCALES,
  E2E_NEW_YEAR_STAR_SOURCE_KEY,
  E2E_NEW_YEAR_STAR_VIEWS,
  E2E_NEW_YEAR_STAR_ZONES_KEY,
  E2E_NEW_YEAR_STARS_GROUP_NAME,
  E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS,
  E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS,
  E2E_NEW_YEAR_STARS_LOW_MAX_TRIANGLES,
  E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS,
  E2E_NEW_YEAR_STARS_TRAVEL_ZONE,
} from "../e2e/fixtures/newYearStarFixtures";
import { makeNewYearFullZoneBody, NEW_YEAR_E2E_ZONE_COUNT } from "../e2e/fixtures/newYearFixtures";

describe("new year star e2e fixtures (MFW-138)", () => {
  it("WSTF1 each literal equals its app constant", () => {
    expect(E2E_NEW_YEAR_STARS_GROUP_NAME).toBe(NEW_YEAR_STARS_GROUP_NAME);
    for (const d of STAR_DESIGN_IDS) expect(`${E2E_NEW_YEAR_STAR_BATCH_PREFIX}${d}`).toBe(newYearStarBatchName(d));
    expect(E2E_NEW_YEAR_STAR_ZONES_KEY).toBe(STAR_ZONES_USERDATA_KEY);
    expect(E2E_NEW_YEAR_STAR_SOURCE_KEY).toBe(STAR_SOURCE_USERDATA_KEY);
    expect(E2E_NEW_YEAR_STAR_LOD_KEY).toBe(STAR_LOD_USERDATA_KEY);
    expect(E2E_NEW_YEAR_STAR_REST_SCALES).toEqual(
      Object.fromEntries(
        STAR_DESIGN_IDS.map((d) => {
          const item = makeNewYearFullZoneBody(6).items.find((x) => x.appearance.design === d)!;
          return [newYearStarBatchName(d), Math.fround(SKY_STAR_WORLD_SCALE * skyStarSize(NEW_YEAR_SKY, 6, item.coord))];
        }),
      ),
    );
    expect(E2E_NEW_YEAR_STAR_VIEWS.HIGH.lod).toBe(NEW_YEAR_STAR_TIERS.HIGH.lod);
    expect(E2E_NEW_YEAR_STAR_VIEWS.LOW.lod).toBe(NEW_YEAR_STAR_TIERS.LOW.lod);
    expect(E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS).toBe(NEW_YEAR_STAR_RENDER_BUDGETS.LOW.maxDrawCalls);
    expect(E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS).toBe(STAR_DESIGN_IDS.length);
    expect(E2E_NEW_YEAR_STARS_LOW_MAX_TRIANGLES).toBe(NEW_YEAR_STAR_RENDER_BUDGETS.LOW.maxTriangles);
    expect([...E2E_NEW_YEAR_ALL_ZONES]).toEqual(Array.from({ length: NEW_YEAR_E2E_ZONE_COUNT }, (_, i) => i + 1));
    expect(E2E_NEW_YEAR_STARS_TRAVEL_ZONE).toBe(3);
    // The model-ready wait is a module-local constant of the probe helper: pin it from the source text.
    const probe = readFileSync(join(__dirname, "../e2e/helpers/sceneProbe.ts"), "utf8");
    const m = /const KRATHONG_MODELS_READY_TIMEOUT_MS = ([\d_]+);/.exec(probe);
    expect(m).not.toBeNull();
    expect(E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS).toBe(Number(m![1].replace(/_/g, "")));
  });

  it("WSTF2 the newest / travelled star zones are skyStarZones of the 6-zone sky", () => {
    for (const t of ["HIGH", "LOW"] as const) {
      const max = NEW_YEAR_STAR_TIERS[t].renderedZoneMax;
      expect(E2E_NEW_YEAR_STAR_VIEWS[t].newest).toBe(skyStarZones({ zoneCount: 6, zone: 6 }, max).join(","));
      expect(E2E_NEW_YEAR_STAR_VIEWS[t].travelled).toBe(
        skyStarZones({ zoneCount: 6, zone: E2E_NEW_YEAR_STARS_TRAVEL_ZONE }, max).join(","),
      );
    }
  });

  it("WSTF3 the starred LOW sky bound is the empty-sky shell bound plus one draw call per design", () => {
    expect(E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS).toBe(17);
    expect(E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS).toBe(E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS + E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS);
  });
});
