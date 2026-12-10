// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as ambient from "./ambientLife";
import { buildCrossedFanData, createMoteFrameOut } from "./moteFan";

describe("moteFan (MFW-123)", () => {
  it("MF1 the moved pieces are the ones ambientLife re-exports", () => {
    expect(buildCrossedFanData).toBe(ambient.buildCrossedFanData);
    expect(createMoteFrameOut).toBe(ambient.createMoteFrameOut);
    expect(createMoteFrameOut()).toEqual({ x: 0, y: 0, z: 0, radius: 0 });
    expect(buildCrossedFanData({ segments: 8, rings: 1, falloffExponent: 1 }).indices.length / 3).toBe(24);
  });
});
