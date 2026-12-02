import { act, cleanup, render } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeviceStore } from "@/store/useDeviceStore";
import { loadOrnamentGlbFromDisk } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import type { OrnamentAssets, OrnamentDesignAsset } from "./ornamentAssets";
import { OrnamentAssetsProvider, useOrnamentAssets, useOrnamentDesign } from "./OrnamentAssetsProvider";

const created = vi.hoisted(() => ({ assets: [] as OrnamentAssets[] }));
vi.mock("./ornamentAssets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ornamentAssets")>();
  return {
    ...actual,
    createOrnamentAssets: (...args: Parameters<typeof actual.createOrnamentAssets>) => {
      const a = actual.createOrnamentAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

const seen = { assets: null as OrnamentAssets | null, design: null as OrnamentDesignAsset | null };
function Probe() {
  const assets = useOrnamentAssets();
  const design = useOrnamentDesign("ball_01", "medium");
  useEffect(() => {
    seen.assets = assets;
    seen.design = design;
  }, [assets, design]);
  return null;
}

beforeEach(() => {
  created.assets.length = 0;
  seen.assets = null;
  seen.design = null;
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true }, true);
});
afterEach(() => cleanup());

describe("OrnamentAssetsProvider (MFW-104 StrictMode fix)", () => {
  it("OP1 under StrictMode a requested design still loads (the children's set is not latched)", async () => {
    render(
      <StrictMode>
        <OrnamentAssetsProvider loadDesign={loadOrnamentGlbFromDisk}>
          <Probe />
        </OrnamentAssetsProvider>
      </StrictMode>,
    );
    await flush();
    expect(seen.design).not.toBeNull();
    expect(seen.design?.design).toBe("ball_01");
    expect(seen.design?.lod).toBe("medium");
  });

  it("OP2 one set without StrictMode, disposed once on unmount; under StrictMode the real unmount disposes the children's set", () => {
    const plain = render(
      <OrnamentAssetsProvider loadDesign={() => new Promise(() => {})}>
        <Probe />
      </OrnamentAssetsProvider>,
    );
    expect(created.assets).toHaveLength(1);
    expect(seen.assets).toBe(created.assets[0]);
    let disposals = 0;
    created.assets[0].designMaterial.addEventListener("dispose", () => (disposals += 1));
    plain.unmount();
    expect(disposals).toBe(1);

    created.assets.length = 0;
    seen.assets = null;
    const strict = render(
      <StrictMode>
        <OrnamentAssetsProvider loadDesign={() => new Promise(() => {})}>
          <Probe />
        </OrnamentAssetsProvider>
      </StrictMode>,
    );
    const kept = seen.assets as OrnamentAssets | null;
    expect(kept).not.toBeNull();
    expect(created.assets).toContain(kept);
    let keptDisposals = 0;
    kept!.designMaterial.addEventListener("dispose", () => (keptDisposals += 1));
    strict.unmount();
    expect(keptDisposals).toBe(1);
  });
});
