// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* MFW-144: Find My adds no frame loop: SkyCameraRig steps the pan flight and the viewport's onSceneFrame runs the star mark. */
const DIR = "src/components/canvas3d/newYear";
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("new year Find My frame loop (MFW-144)", () => {
  it("NFL1 the new files have no useFrame; the viewport runs the mark tick and passes the pan flight and the zoom; the rig steps them", () => {
    for (const f of ["NewYearStarMark.tsx", "useNewYearFindMy.ts", "starMark.ts"]) expect(read(`${DIR}/${f}`), f).not.toContain("useFrame");
    const viewport = read(`${DIR}/NewYearSceneViewport.tsx`);
    expect(viewport).toContain("starMarkTickRef.current?.()");
    expect(viewport).toContain("getPanFlight={getPanFlight}");
    expect(viewport).toContain("getSkyZoom={getSkyZoom}");
    expect(read(`${DIR}/SkyCameraRig.tsx`)).toContain("stepSkyPanFlight(");
    expect(read(`${DIR}/SkyCameraRig.tsx`)).toContain("stepSkyZoom(");
  });
});
