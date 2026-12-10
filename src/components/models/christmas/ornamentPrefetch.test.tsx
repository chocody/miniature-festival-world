import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ORNAMENT_TIERS } from "@/config/events/christmas.ornaments.config";
import { ORNAMENT_DEFAULT_DESIGN, ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import { ORNAMENT_HERO_LOD } from "@/config/ornamentModels.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import type { OrnamentDesignLoad } from "./ornamentDesignLoader";

const loads = vi.hoisted(() => ({ fn: null as null | ((...a: Parameters<OrnamentDesignLoad>) => ReturnType<OrnamentDesignLoad>) }));
vi.mock("./ornamentDesignLoader", () => ({
  loadOrnamentDesign: (...a: Parameters<OrnamentDesignLoad>) => loads.fn!(...a),
}));

import { ornamentPrefetchList, prefetchOrnamentModels, useOrnamentModelPrefetch } from "./ornamentPrefetch";

const never = () => new Promise<never>(() => {});

function Probe({ enabled }: { enabled: boolean }) {
  useOrnamentModelPrefetch(enabled);
  return null;
}

beforeEach(() => {
  loads.fn = vi.fn<OrnamentDesignLoad>(never);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: false, qualityTier: "MEDIUM" }, true);
});
afterEach(() => cleanup());

describe("ornament model prefetch (MFW-161)", () => {
  it("OP1 the default design at the hero LOD, then every design at the tier's tree LOD", () => {
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
      expect(ornamentPrefetchList(tier)).toEqual([
        [ORNAMENT_DEFAULT_DESIGN, ORNAMENT_HERO_LOD],
        ...ORNAMENT_DESIGN_IDS.map((d) => [d, ORNAMENT_TIERS[tier].lod]),
      ]);
    }
  });

  it("OP2 prefetch asks the loader for each file and swallows a failure", async () => {
    const load = vi.fn<OrnamentDesignLoad>(() => Promise.reject(new Error("HTTP 404")));
    const onUnhandled = vi.fn();
    process.on("unhandledRejection", onUnhandled);
    prefetchOrnamentModels("LOW", load);
    await new Promise((r) => setTimeout(r, 0));
    process.off("unhandledRejection", onUnhandled);
    expect(load.mock.calls).toEqual(ornamentPrefetchList("LOW").map(([d, l]) => [d, l]));
    expect(onUnhandled).not.toHaveBeenCalled();
  });

  it("OP3 the hook waits for the tier, skips when disabled, and uses the session loader", () => {
    const { rerender } = render(<Probe enabled />);
    expect(loads.fn).not.toHaveBeenCalled();
    rerender(<Probe enabled={false} />);
    useDeviceStore.setState({ profiled: true, qualityTier: "HIGH" });
    rerender(<Probe enabled={false} />);
    expect(loads.fn).not.toHaveBeenCalled();
    rerender(<Probe enabled />);
    expect(vi.mocked(loads.fn!).mock.calls).toEqual(ornamentPrefetchList("HIGH").map(([d, l]) => [d, l]));
  });
});
