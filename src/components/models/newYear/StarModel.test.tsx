import { act, cleanup, render } from "@testing-library/react";
import { MeshStandardMaterial, BufferGeometry } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDeviceStore } from "@/store/useDeviceStore";
import { StarAssetsProvider, useStarAssets } from "./StarAssetsProvider";
import { createStarMesh, STAR_DESIGN_USERDATA_KEY, StarModel } from "./StarModel";
import type { StarDesignLoad } from "./starDesignLoader";

afterEach(() => {
  cleanup();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});

const triangle = () => ({
  positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  colors: new Uint8Array(12).fill(200),
  indices: Uint16Array.from([0, 1, 2]),
});
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const count = (c: HTMLElement, selector: string) => c.querySelectorAll(selector).length;
const BODY = 'primitive[name="star-design-body"]';
const FALLBACK = 'primitive[name="star-fallback"]';

describe("StarModel (MFW-140)", () => {
  it("SM1 the sparkle renders the design body at once; its mesh carries the design id", () => {
    useDeviceStore.setState({ profiled: true });
    const load = vi.fn<StarDesignLoad>(() => new Promise(() => {}));
    const { container } = render(
      <StarAssetsProvider loadDesign={load}>
        <StarModel design="star_sparkle_01" />
      </StarAssetsProvider>,
    );
    expect(count(container, BODY)).toBe(1);
    expect(count(container, FALLBACK)).toBe(0);
    expect(load).not.toHaveBeenCalled();
    const mesh = createStarMesh(new BufferGeometry(), new MeshStandardMaterial(), "star_sparkle_01", "star-design-body");
    expect(mesh.userData[STAR_DESIGN_USERDATA_KEY]).toBe("star_sparkle_01");
    expect(STAR_DESIGN_USERDATA_KEY).toBe("starDesign");
    expect(mesh.castShadow).toBe(false);
    expect(mesh.receiveShadow).toBe(false);
  });

  it("SM2 the classic shows the fallback while loading, then the body", async () => {
    useDeviceStore.setState({ profiled: true });
    let resolve!: (d: ReturnType<typeof triangle>) => void;
    const load = vi.fn<StarDesignLoad>(() => new Promise((r) => (resolve = r)));
    const { container } = render(
      <StarAssetsProvider loadDesign={load}>
        <StarModel design="star_classic_01" />
      </StarAssetsProvider>,
    );
    expect(count(container, FALLBACK)).toBe(1);
    expect(count(container, BODY)).toBe(0);
    await act(async () => resolve(triangle()));
    await flush();
    expect(count(container, BODY)).toBe(1);
    expect(count(container, FALLBACK)).toBe(0);
  });

  it("SM3 the LOD defaults to full; nothing loads before profiling", () => {
    const load = vi.fn<StarDesignLoad>(() => new Promise(() => {}));
    render(
      <StarAssetsProvider loadDesign={load}>
        <StarModel design="star_classic_01" />
      </StarAssetsProvider>,
    );
    expect(load).not.toHaveBeenCalled();
    cleanup();
    useDeviceStore.setState({ profiled: true });
    render(
      <StarAssetsProvider loadDesign={load}>
        <StarModel design="star_classic_01" />
      </StarAssetsProvider>,
    );
    expect(load).toHaveBeenCalledWith("star_classic_01", "full");
  });

  it("SM4 useStarAssets outside the provider throws", () => {
    function Probe() {
      useStarAssets();
      return null;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow("StarAssetsProvider");
    spy.mockRestore();
  });
});
