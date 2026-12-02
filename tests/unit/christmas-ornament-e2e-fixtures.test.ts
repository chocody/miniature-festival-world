// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "../../src/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS } from "../../src/config/ornamentDesigns.config";
import { DROP_TO_LOW_FPS_THRESHOLD, FPS_SUSTAIN_MS, FPS_WARMUP_MS } from "../../src/config/performance.config";
import {
  CHRISTMAS_ORNAMENTS_GROUP_NAME,
  christmasOrnamentBatchName,
  ORNAMENT_BANDS_USERDATA_KEY,
  ORNAMENT_LOD_USERDATA_KEY,
  ORNAMENT_SOURCE_USERDATA_KEY,
} from "../../src/components/canvas3d/christmas/christmasOrnamentBatches";
import { parsePersistableCoord } from "../../src/core/coordinates/validateCoord";
import { parseOrnamentAppearance } from "../../src/core/customization/ornamentAppearance";
import { slotsOfBand } from "../../src/core/world/growingTree";
import { toClientPublicCreation } from "../../src/services/api/zoneClient";
import {
  CHRISTMAS_E2E_CROWN_ROWS,
  CHRISTMAS_E2E_DROP_TO_LOW_FPS,
  CHRISTMAS_E2E_FPS_SAMPLE_MS,
  CHRISTMAS_E2E_FPS_WARMUP_MS,
  CHRISTMAS_E2E_ORNAMENT_BANDS_KEY,
  CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX,
  CHRISTMAS_E2E_ORNAMENT_DESIGNS,
  CHRISTMAS_E2E_ORNAMENT_LOD_KEY,
  CHRISTMAS_E2E_ORNAMENT_SOURCE_KEY,
  CHRISTMAS_E2E_ORNAMENTS_GROUP_NAME,
  CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS,
  CHRISTMAS_E2E_SKIRT_ROWS,
  CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND,
  CHRISTMAS_E2E_UPSTREAM_LABEL,
  christmasE2eBandSlots,
  CHRISTMAS_E2E_RECORD_FPS_ENV,
  makeChristmasFullBandBody,
  recordsFpsOnly,
} from "../e2e/fixtures/christmasOrnamentFixtures";

const plainRows = (rows: readonly { heightRatio: number; count: number; angleOffsetDeg: number }[]) =>
  rows.map(({ heightRatio, count, angleOffsetDeg }) => ({ heightRatio, count, angleOffsetDeg }));

describe("christmas ornament e2e fixtures (MFW-104)", () => {
  it("OF1 each literal equals its app constant", () => {
    expect([...CHRISTMAS_E2E_ORNAMENT_DESIGNS]).toEqual([...ORNAMENT_DESIGN_IDS]);
    expect(CHRISTMAS_E2E_CROWN_ROWS.map(plainRows)).toEqual(CHRISTMAS_TREE.crownTiers.map((t) => plainRows(t.rows)));
    expect(plainRows(CHRISTMAS_E2E_SKIRT_ROWS)).toEqual(plainRows(CHRISTMAS_TREE.skirtTier.rows));
    expect(CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND).toBe(CHRISTMAS_TREE.skirtTiersPerBand);
    expect(CHRISTMAS_E2E_DROP_TO_LOW_FPS).toBe(DROP_TO_LOW_FPS_THRESHOLD);
    expect(CHRISTMAS_E2E_FPS_WARMUP_MS).toBe(FPS_WARMUP_MS);
    expect(CHRISTMAS_E2E_FPS_SAMPLE_MS).toBe(FPS_SUSTAIN_MS);
    expect(CHRISTMAS_E2E_ORNAMENTS_GROUP_NAME).toBe(CHRISTMAS_ORNAMENTS_GROUP_NAME);
    for (const d of ORNAMENT_DESIGN_IDS) expect(`${CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX}${d}`).toBe(christmasOrnamentBatchName(d));
    expect(CHRISTMAS_E2E_ORNAMENT_SOURCE_KEY).toBe(ORNAMENT_SOURCE_USERDATA_KEY);
    expect(CHRISTMAS_E2E_ORNAMENT_LOD_KEY).toBe(ORNAMENT_LOD_USERDATA_KEY);
    expect(CHRISTMAS_E2E_ORNAMENT_BANDS_KEY).toBe(ORNAMENT_BANDS_USERDATA_KEY);
    expect(CHRISTMAS_E2E_UPSTREAM_LABEL).toBe(CHRISTMAS_COPY.zoneNav.upstream);
    // The krathong-models wait is a module-local constant of the probe helper: pin it from the source text.
    const probe = readFileSync(join(__dirname, "../e2e/helpers/sceneProbe.ts"), "utf8");
    const m = /const KRATHONG_MODELS_READY_TIMEOUT_MS = ([\d_]+);/.exec(probe);
    expect(m).not.toBeNull();
    expect(CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS).toBe(Number(m![1].replace(/_/g, "")));
  });

  it.each([
    [1, 75],
    [2, 78],
    [12, 78],
  ])("OF2 band %i slots equal slotsOfBand (%i)", (band, count) => {
    const slots = christmasE2eBandSlots(band);
    expect(slots).toHaveLength(count);
    expect(slots).toEqual(slotsOfBand(CHRISTMAS_TREE, band).map((s) => ({ ...s })));
  });

  it("OF3 every full-band item passes the client gate, the coord and the appearance parsers; six designs; no private keys", () => {
    for (let band = 1; band <= 12; band++) {
      const body = makeChristmasFullBandBody(band);
      expect(body.zoneId).toBe(band);
      const designs = new Set<string>();
      for (const raw of body.items) {
        const item = toClientPublicCreation(raw, "christmas", band);
        expect(item).not.toBeNull();
        expect(parsePersistableCoord(item!.coord).ok).toBe(true);
        const appearance = parseOrnamentAppearance(item!.appearance);
        expect(appearance.ok).toBe(true);
        if (appearance.ok) designs.add(appearance.appearance.design);
      }
      expect([...designs].sort()).toEqual([...ORNAMENT_DESIGN_IDS].sort());
      const json = JSON.stringify(body);
      expect(json).not.toMatch(/owner_token|private_wish_text|ownerToken|privateWishText/);
    }
  });

  it("OF4 CE1 records FPS without asserting only on GitHub Actions (GITHUB_ACTIONS=true); CI=1 alone still asserts", () => {
    expect(CHRISTMAS_E2E_RECORD_FPS_ENV).toBe("GITHUB_ACTIONS");
    expect(recordsFpsOnly({ GITHUB_ACTIONS: "true" })).toBe(true);
    expect(recordsFpsOnly({ GITHUB_ACTIONS: "true", CI: "true" })).toBe(true);
    for (const env of [
      {},
      { CI: "1" },
      { CI: "true" },
      { GITHUB_ACTIONS: "1" },
      { GITHUB_ACTIONS: "false" },
      { GITHUB_ACTIONS: "" },
      { GITHUB_ACTIONS: "TRUE" },
      { GITHUB_ACTIONS: undefined, CI: "1", PERF_AUDIT_RECORD_ONLY: "1" },
    ]) {
      expect(recordsFpsOnly(env)).toBe(false);
    }
  });
});
