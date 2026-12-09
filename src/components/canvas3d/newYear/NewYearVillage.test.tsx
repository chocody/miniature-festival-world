import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedPartProps } from "@/components/canvas3d/InstancedPart";
import { NEW_YEAR_VILLAGE_ROOF_PART } from "@/config/events/newYear.village.config";
import { VILLAGE_LIGHTS } from "@/config/look.config";
import { VILLAGE_FOLIAGE_PARTS, VILLAGE_HOUSE_BODY_PARTS } from "@/config/villageParts.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES as N } from "./newYearVillageLayout";
import { NewYearVillage } from "./NewYearVillage";

const r3f = vi.hoisted(() => ({ useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: () => {} }),
  useFrame: r3f.useFrame,
}));

const rec = vi.hoisted(() => ({ parts: [] as import("@/components/canvas3d/InstancedPart").InstancedPartProps[] }));
vi.mock("@/components/canvas3d/InstancedPart", () => ({
  InstancedPart: (p: InstancedPartProps) => {
    rec.parts.push(p);
    return null;
  },
}));

beforeEach(() => {
  rec.parts.length = 0;
  r3f.useFrame.mockClear();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});
afterEach(() => cleanup());

function lastRender(): InstancedPartProps[] {
  const out = new Map<string, InstancedPartProps>();
  for (const p of rec.parts) out.set(p.name, p);
  return [...out.values()];
}
const byName = (name: string) => lastRender().find((p) => p.name === name);

describe("NewYearVillage (MFW-136)", () => {
  it("NVG1 HIGH: the draw order, the full shell, the teal roofs, the full clumps, shadows on", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    render(<NewYearVillage shadows />);
    const parts = lastRender();
    expect(parts.map((p) => p.name)).toEqual([
      N.houseShells,
      N.houseRoofs,
      N.houseWindows,
      N.pineTrunks,
      N.pineClumps,
      N.lampPosts,
      N.lampHeads,
      N.villagerBodies,
      N.villagerHeads,
      N.villagerHats,
    ]);
    expect(byName(N.houseShells)!.part).toBe(VILLAGE_HOUSE_BODY_PARTS.FULL);
    expect(byName(N.houseRoofs)!.part).toBe(NEW_YEAR_VILLAGE_ROOF_PART);
    expect(byName(N.pineClumps)!.part).toBe(VILLAGE_FOLIAGE_PARTS.FULL.leafClump);
    expect(parts.every((p) => p.materialKind === undefined)).toBe(true);
    expect(parts.every((p) => p.shadows === true)).toBe(true);
  });

  it("NVG2 LOW: 7 draws, the lite shell and light foliage, no villagers, shadows follow the prop", () => {
    useDeviceStore.setState({ qualityTier: "LOW" });
    render(<NewYearVillage shadows={false} />);
    const parts = lastRender();
    expect(parts).toHaveLength(7);
    expect(byName(N.houseShells)!.part).toBe(VILLAGE_HOUSE_BODY_PARTS.LITE);
    expect(byName(N.pineTrunks)!.part).toBe(VILLAGE_FOLIAGE_PARTS.LIGHT.treeTrunk);
    expect(byName(N.pineClumps)!.part).toBe(VILLAGE_FOLIAGE_PARTS.LIGHT.leafClump);
    expect(parts.some((p) => p.name.startsWith("new-year-village-villager"))).toBe(false);
    expect(parts.every((p) => p.shadows === false)).toBe(true);
  });

  it("NVG3 MEDIUM: 4 villagers with 2 hats", () => {
    useDeviceStore.setState({ qualityTier: "MEDIUM" });
    render(<NewYearVillage shadows />);
    expect(byName(N.villagerBodies)!.transforms).toHaveLength(4);
    expect(byName(N.villagerHats)!.transforms).toHaveLength(2);
  });

  it("NVG4 windows and lamp heads are lit at the NIGHT levels whatever the day / night choice is", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    for (const choice of ["DAY", "AUTO", "NIGHT"] as const) {
      cleanup();
      rec.parts.length = 0;
      useDeviceStore.setState({ lightPresetChoice: choice });
      render(<NewYearVillage shadows />);
      for (const p of lastRender()) {
        const want =
          p.name === N.houseWindows
            ? VILLAGE_LIGHTS.NIGHT.windowEmissiveIntensity
            : p.name === N.lampHeads
              ? VILLAGE_LIGHTS.NIGHT.lanternEmissiveIntensity
              : undefined;
        expect(p.emissiveIntensity, `${choice} ${p.name}`).toBe(want);
      }
    }
  });

  it("NVG5 reduced motion changes nothing and nothing animates", () => {
    useDeviceStore.setState({ qualityTier: "HIGH", reducedMotion: false });
    render(<NewYearVillage shadows />);
    const plain = lastRender();
    cleanup();
    rec.parts.length = 0;
    useDeviceStore.setState({ reducedMotion: true });
    render(<NewYearVillage shadows />);
    expect(lastRender()).toEqual(plain);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });
});
