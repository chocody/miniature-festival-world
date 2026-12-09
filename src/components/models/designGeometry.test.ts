// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DesignMeshData } from "@/core/customization/designGlb";
import { buildDesignGeometry } from "./designGeometry";

describe("buildDesignGeometry (MFW-140)", () => {
  it("DG1 position / normal are 3-wide, colour is normalized RGBA, the index keeps its length", () => {
    const data: DesignMeshData = {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      colors: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]),
      indices: new Uint16Array([0, 1, 2]),
    };
    const g = buildDesignGeometry(data);
    expect(g.getAttribute("position").itemSize).toBe(3);
    expect(g.getAttribute("normal").itemSize).toBe(3);
    expect(g.getAttribute("color").itemSize).toBe(4);
    expect(g.getAttribute("color").normalized).toBe(true);
    expect(g.getIndex()!.count).toBe(data.indices.length);
    expect(g.boundingSphere).not.toBeNull();
    g.dispose();
  });
});
