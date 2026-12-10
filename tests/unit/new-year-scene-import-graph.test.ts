// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_E2E_RIVER_CHUNK_MARKER } from "../e2e/fixtures/christmasFixtures";
import { reachable, rel, ROOT } from "./helpers/importGraph";

/*
 * MFW-140: the New Year scene chunk never reaches the river scene (canvas3d/index.tsx), the Christmas or Loy Krathong scenes, models
 * and configs, or the `@/core/world` barrel. The resolver lives in helpers/importGraph.ts.
 */
const ENTRY = path.join(ROOT, "src/components/canvas3d/newYear/NewYearSceneViewport.tsx");
const RIVER_INDEX = path.join(ROOT, "src/components/canvas3d/index.tsx");
/*
 * Pure constant modules the star chunk reaches through shared config / geometry helpers, accepted as they are (reported in MFW-140):
 * ornamentModels.config (the shared model budgets) imports christmas.tree.config, and starMeshData -> krathongMeshData ->
 * krathongAssembler / sockets import loyKrathong.config (socket ids). No scene, model or store code of either event is reached.
 */
const ALLOWED_CONFIG = [
  "src/config/events/christmas.tree.config.ts",
  "src/config/events/loyKrathong.config.ts",
  // MFW-136: the generated owner house model (data only) that villageParts.config reaches; same exception as the Christmas IG6.
  "src/config/events/loyKrathong.houseModel.ts",
];
const FORBIDDEN = [
  (f: string) => f === "src/components/canvas3d/index.tsx",
  (f: string) => f.startsWith("src/components/canvas3d/christmas/"),
  (f: string) => f.startsWith("src/components/models/loyKrathong/"),
  (f: string) => f.startsWith("src/components/models/christmas/"),
  (f: string) => f === "src/core/world/index.ts",
  (f: string) => /^src\/config\/events\/(loyKrathong|christmas)\./.test(f),
];

describe("new year scene import graph (MFW-140)", () => {
  it("IG1 nothing reachable from the New Year viewport is the river or Christmas scene, their models / configs or the world barrel", () => {
    const files = [...reachable(ENTRY)].map(rel);
    expect(files.filter((f) => !ALLOWED_CONFIG.includes(f) && FORBIDDEN.some((bad) => bad(f)))).toEqual([]);
    // The walk really covers the scene (guards against a resolver that silently stops).
    for (const f of [
      "src/components/canvas3d/useHeroView.ts",
      "src/components/canvas3d/useHeroPointerInput.ts",
      "src/components/canvas3d/SceneLightRig.tsx",
      "src/components/models/newYear/StarModel.tsx",
      "src/core/interaction/heroView.ts",
      // MFW-135: the Christmas shell helpers it reuses (shared modules, not canvas3d/christmas/**) and the scene shell itself.
      "src/components/canvas3d/sceneRenderSettings.ts",
      "src/components/canvas3d/sceneLook.ts",
      "src/components/canvas3d/geometry.ts",
      "src/core/camera/viewportFraming.ts",
      "src/core/performance/renderPixelRatio.ts",
      "src/components/canvas3d/newYear/NewYearEnvironment.tsx",
      "src/core/world/skyBackdrop.ts",
      "src/core/world/segmentDigits.ts",
      "src/core/world/constellationSky.ts",
      "src/config/events/newYear.look.config.ts",
      // MFW-136: the village.
      "src/components/canvas3d/newYear/NewYearVillage.tsx",
      "src/components/canvas3d/newYear/newYearVillageLayout.ts",
      "src/config/events/newYear.village.config.ts",
      "src/core/world/ringVillage.ts",
      "src/components/canvas3d/InstancedPart.tsx",
      "src/config/villageParts.config.ts",
      // MFW-149: the plaza effects (launchpads, sculpture glow, confetti) and the shared effects they reuse.
      "src/components/canvas3d/newYear/NewYearPlazaFx.tsx",
      "src/components/canvas3d/newYear/newYearPlazaFx.ts",
      "src/components/canvas3d/effects/SceneEffects.tsx",
      "src/components/canvas3d/effects/effectMeshes.ts",
      "src/core/effects/confettiCurves.ts",
      "src/config/events/newYear.fx.config.ts",
      // MFW-138: the wish stars of the streamed zones and the shared idle-redraw ticker.
      "src/components/canvas3d/newYear/NewYearStars.tsx",
      "src/components/canvas3d/newYear/newYearStarBatches.ts",
      "src/core/world/skyStars.ts",
      "src/config/events/newYear.stars.config.ts",
      "src/components/canvas3d/idleRedraw.ts",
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
});
