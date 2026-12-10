// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * MFW-149: the New Year canvas keeps exactly one frame loop. SkyCameraRig (MFW-137) owns it and runs the plaza effects tick through
 * its onFrame prop; NewYearPlazaFx and the viewport register none. MFW-138: the wish-star twinkle rides the same onFrame.
 */
const DIR = "src/components/canvas3d/newYear";
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("new year frame loop (MFW-149)", () => {
  it("NYF1 exactly one non-test .tsx file under newYear/ calls useFrame; the plaza fx rides a tick; the viewport has no useFrame", () => {
    const files = readdirSync(join(process.cwd(), DIR)).filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$/.test(f));
    const withFrame = files.filter((f) => read(`${DIR}/${f}`).includes("useFrame("));
    expect(withFrame).toEqual(["SkyCameraRig.tsx"]);
    const fx = read(`${DIR}/NewYearPlazaFx.tsx`);
    expect(fx).toContain("tickRef={");
    expect(fx).not.toContain("useFrame");
    expect(read(`${DIR}/NewYearSceneViewport.tsx`)).not.toContain("useFrame(");
    expect(read(`${DIR}/NewYearSceneViewport.tsx`)).toContain("onFrame={onSceneFrame}");
  });

  it("NYF2 the wish stars (MFW-138) have no useFrame; their tick rides the viewport's onSceneFrame", () => {
    expect(read(`${DIR}/NewYearStars.tsx`)).not.toContain("useFrame");
    const viewport = read(`${DIR}/NewYearSceneViewport.tsx`);
    expect(viewport).toContain("tickRef={starsTickRef}");
    expect(viewport).toContain("starsTickRef.current?.()");
  });

  it("NYF4 (MFW-145) the star inspect has no useFrame; the bubble anchor rides the stars' tick", () => {
    expect(read(`${DIR}/NewYearStarInspect.tsx`)).not.toContain("useFrame");
    expect(read(`${DIR}/NewYearStars.tsx`)).toContain("bubbleTickRef.current?.()");
  });

  it("NYF3 (MFW-143) the sky rise steps in SkyCameraRig's frame and the viewport hands it the rise and its group", () => {
    const rig = read(`${DIR}/SkyCameraRig.tsx`);
    expect(rig).toContain("stepTreeRise(");
    expect(rig).toContain("NEW_YEAR_SKY_RISE");
    const viewport = read(`${DIR}/NewYearSceneViewport.tsx`);
    expect(viewport).toContain("getRise={sky.getRise}");
    expect(viewport).toContain("riseGroupRef={sky.riseGroupRef}");
  });

  it("NYF5 (MFW-142) the star flight has no useFrame; its tick rides the viewport's onSceneFrame", () => {
    expect(read(`${DIR}/NewYearStarFlight.tsx`)).not.toContain("useFrame");
    const viewport = read(`${DIR}/NewYearSceneViewport.tsx`);
    expect(viewport).toContain("tickRef={starFlightTickRef}");
    expect(viewport).toContain("starFlightTickRef.current?.(");
  });
});
