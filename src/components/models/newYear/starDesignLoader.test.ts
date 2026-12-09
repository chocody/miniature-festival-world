// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeGlb } from "../../../../scripts/krathong-models-lib.mjs";
import { loadStarDesign, resetStarDesignLoaderForTests } from "./starDesignLoader";

function glbBuffer(): ArrayBuffer {
  const bytes = writeGlb({
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Uint8Array(12).fill(255),
    indices: [0, 1, 2],
  });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

beforeEach(resetStarDesignLoaderForTests);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("star design loader (MFW-140)", () => {
  it("SL1 one fetch and one promise per (design, lod)", async () => {
    const fetchMock = vi.fn((url: string) => {
      void url;
      return Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(glbBuffer()) });
    });
    vi.stubGlobal("fetch", fetchMock);
    const a = loadStarDesign("star_classic_01", "full");
    const b = loadStarDesign("star_classic_01", "full");
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/models/new-year/star_classic_01.full.glb");
    expect((await a).indices).toHaveLength(3);
  });

  it("SL2 a procedural design rejects without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadStarDesign("star_sparkle_01", "full")).rejects.toThrow("procedural");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("SL3 a non-200 response rejects and is not retried", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadStarDesign("star_classic_01", "full")).rejects.toThrow("HTTP 404");
    await expect(loadStarDesign("star_classic_01", "full")).rejects.toThrow("HTTP 404");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
