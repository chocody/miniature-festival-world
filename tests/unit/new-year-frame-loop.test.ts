// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * MFW-149: the New Year canvas keeps exactly one frame loop. SkyCameraRig (MFW-137) owns it and runs the plaza effects tick through
 * its onFrame prop; NewYearPlazaFx and the viewport register none.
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
});
