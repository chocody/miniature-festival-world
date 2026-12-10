// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_E2E_RIVER_CHUNK_MARKER } from "../e2e/fixtures/christmasFixtures";
import { reachable, rel, ROOT, valueSpecifiers } from "./helpers/importGraph";

/*
 * MFW-100: the Christmas scene chunk never reaches the river scene (canvas3d/index.tsx), the Loy Krathong models and configs or
 * the `@/core/world` barrel. The resolver lives in helpers/importGraph.ts (MFW-140).
 */
const ENTRY = path.join(ROOT, "src/components/canvas3d/christmas/ChristmasSceneViewport.tsx");
const RIVER_INDEX = path.join(ROOT, "src/components/canvas3d/index.tsx");

const HOUSE_MODEL = "src/config/events/loyKrathong.houseModel.ts";
const FORBIDDEN = [
  (f: string) => f === "src/components/canvas3d/index.tsx",
  (f: string) => f.startsWith("src/components/models/loyKrathong/"),
  (f: string) => f === "src/core/world/index.ts",
  // MFW-105: the generated owner house model (data only, type-only imports) is the one Loy module the village reuses (IG6).
  (f: string) => f.startsWith("src/config/events/loyKrathong.") && f !== HOUSE_MODEL,
];

describe("christmas scene import graph (MFW-100)", () => {
  it("IG1 nothing reachable from the Christmas viewport is the river scene, Loy models / configs or the world barrel", () => {
    const files = [...reachable(ENTRY)].map(rel);
    expect(files.filter((f) => FORBIDDEN.some((bad) => bad(f)))).toEqual([]);
    // The walk really covers the scene (guards against a resolver that silently stops).
    for (const f of [
      "src/components/canvas3d/christmas/ChristmasTreeScene.tsx",
      "src/components/canvas3d/christmas/christmasTreeMeshes.ts",
      "src/components/canvas3d/SceneLightRig.tsx",
      "src/components/canvas3d/sceneRenderSettings.ts",
      "src/core/world/growingTreeLayout.ts",
      "src/services/api/zonePagination.ts",
    ]) {
      expect(files).toContain(f);
    }
  });

  it("IG4 the hero ornament, its model and the hero view control are in the walk (MFW-106)", () => {
    const files = [...reachable(ENTRY)].map(rel);
    for (const f of [
      "src/components/models/christmas/OrnamentModel.tsx",
      "src/components/canvas3d/christmas/ChristmasHeroOrnament.tsx",
      "src/core/interaction/heroView.ts",
    ]) {
      expect(files).toContain(f);
    }
  });

  it("IG2 no reached file holds the river canvas marker; the river scene does", () => {
    for (const f of reachable(ENTRY)) {
      expect({ f: rel(f), marker: readFileSync(f, "utf8").includes(CHRISTMAS_E2E_RIVER_CHUNK_MARKER) }).toEqual({ f: rel(f), marker: false });
    }
    expect(readFileSync(RIVER_INDEX, "utf8")).toContain(CHRISTMAS_E2E_RIVER_CHUNK_MARKER);
  });

  it("IG3 control: the river scene reaches models/loyKrathong/", () => {
    expect([...reachable(RIVER_INDEX)].map(rel).some((f) => f.startsWith("src/components/models/loyKrathong/"))).toBe(true);
  });

  it("IG5 the ornament inspect pick and anchor are in the walk; the DOM bubble / popup stay in the main chunk (MFW-112)", () => {
    const files = [...reachable(ENTRY)].map(rel);
    for (const f of ["src/components/canvas3d/christmas/OrnamentBubbleAnchor.tsx", "src/components/canvas3d/christmas/ornamentInspect.ts"]) {
      expect(files).toContain(f);
    }
    for (const f of [
      "src/components/ui/InspectPopup.tsx",
      "src/components/ui/WishBubble.tsx",
      "src/components/ui/ChristmasOrnamentInspect.tsx",
    ]) {
      expect(files).not.toContain(f);
    }
  });

  it("IG6 the winter village, its parts and the house model are in the walk; the house model imports no value (MFW-105)", () => {
    const files = [...reachable(ENTRY)].map(rel);
    for (const f of [
      "src/components/models/christmas/ChristmasVillage.tsx",
      "src/components/models/christmas/ChristmasProps.tsx",
      "src/config/villageParts.config.ts",
      "src/core/world/ringVillage.ts",
      "src/core/world/houseFeatures.ts",
      "src/components/canvas3d/InstancedPart.tsx",
      HOUSE_MODEL,
    ]) {
      expect(files).toContain(f);
    }
    expect(valueSpecifiers(readFileSync(path.join(ROOT, HOUSE_MODEL), "utf8"))).toEqual([]);
    expect(files).not.toContain("src/core/world/riverEnvironment.ts");
  });

  it("IG7 the plaza taps reach the effect layer without the river modules (MFW-114)", () => {
    const files = [...reachable(ENTRY)].map(rel);
    for (const f of [
      "src/components/canvas3d/effects/SceneEffects.tsx",
      "src/components/canvas3d/effects/effectMeshes.ts",
      "src/components/canvas3d/effects/effectAnchors.ts",
      "src/components/canvas3d/effects/PropTapProxies.tsx",
      "src/components/canvas3d/effects/propTapTargets.ts",
      "src/components/canvas3d/foliageSway.ts",
      "src/components/canvas3d/christmas/ChristmasVillageTaps.tsx",
      "src/components/canvas3d/christmas/plazaTaps.ts",
      "src/components/models/christmas/christmasVillageTaps.ts",
      "src/core/customization/leafShellMeshData.ts",
      "src/core/world/foliageSwayShear.ts",
    ]) {
      expect(files).toContain(f);
    }
    for (const f of [
      "src/components/canvas3d/effects/sceneEffectAnchors.ts",
      "src/core/customization/krathongMeshData.ts",
      "src/core/customization/krathongAssembler.ts",
      "src/core/world/riversideFoliage.ts",
    ]) {
      expect(files).not.toContain(f);
    }
  });

  it("IG8 the river scene still passes the endless-river frame to SceneEffects (MFW-114)", () => {
    const source = readFileSync(RIVER_INDEX, "utf8");
    const start = source.search(/<SceneEffects\s/); // the element, not <SceneEffectsHandle>
    expect(start).toBeGreaterThanOrEqual(0);
    const end = source.indexOf("/>", start);
    expect(end).toBeGreaterThan(start);
    expect(source.slice(start, end)).toContain("frame={ENDLESS}");
    expect(source).toContain("const ENDLESS = getLoyKrathongEndlessRiverFrame()");
  });

  it("IG9 the snowfall and its mote pieces are in the walk; the river's ambient life is not (MFW-123)", () => {
    const files = [...reachable(ENTRY)].map(rel);
    for (const f of [
      "src/components/canvas3d/christmas/ChristmasSnow.tsx",
      "src/components/canvas3d/christmas/christmasSnowMeshes.ts",
      "src/core/world/snowfall.ts",
      "src/core/world/moteFan.ts",
      "src/components/canvas3d/blobShadowMeshes.ts",
      "src/components/canvas3d/idleRedraw.ts",
    ]) {
      expect(files).toContain(f);
    }
    for (const f of ["src/core/world/ambientLife.ts", "src/components/canvas3d/ambientMeshes.ts"]) expect(files).not.toContain(f);
  });
});
