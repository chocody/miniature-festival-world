import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedPartProps } from "@/components/canvas3d/InstancedPart";
import { CHRISTMAS_PINE_PARTS, CHRISTMAS_SNOWY_ROOF_PART } from "@/config/events/christmas.village.config";
import { VILLAGE_LIGHTS } from "@/config/look.config";
import { VILLAGE_HOUSE_BODY_PARTS, VILLAGER_PARTS } from "@/config/villageParts.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { CHRISTMAS_VILLAGE_OBJECT_NAMES as N } from "./christmasVillageLayout";
import { ChristmasVillage } from "./ChristmasVillage";

const r3f = vi.hoisted(() => ({ useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: () => {} }),
  useFrame: r3f.useFrame,
}));

const rec = vi.hoisted(() => ({
  parts: [] as import("@/components/canvas3d/InstancedPart").InstancedPartProps[],
  props: [] as { visible: boolean; shadows: boolean }[],
}));
vi.mock("@/components/canvas3d/InstancedPart", () => ({
  InstancedPart: (p: InstancedPartProps) => {
    rec.parts.push(p);
    return null;
  },
}));
vi.mock("./ChristmasProps", () => ({
  ChristmasProps: (p: { visible: boolean; shadows: boolean }) => {
    rec.props.push(p);
    return null;
  },
}));

beforeEach(() => {
  rec.parts.length = 0;
  rec.props.length = 0;
  r3f.useFrame.mockClear();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
  useDeviceStore.setState({ lightPresetChoice: "NIGHT" });
});
afterEach(() => cleanup());

/** The props of the last render, by part name. */
function lastRender(): InstancedPartProps[] {
  const out = new Map<string, InstancedPartProps>();
  for (const p of rec.parts) out.set(p.name, p);
  return [...out.values()];
}
const byName = (name: string) => lastRender().find((p) => p.name === name);
/** The React props of a rendered intrinsic element (jsdom drops boolean attributes of unknown elements such as <group>). */
function reactPropsOf(el: Element): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
  if (!key) throw new Error("no React props on the element");
  return (el as unknown as Record<string, Record<string, unknown>>)[key];
}

describe("ChristmasVillage (MFW-105)", () => {
  it("CV-T1 HIGH: the draw order, the full shell on the standard program, 6 villagers with 3 hats, shadows on", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    render(<ChristmasVillage visible shadows />);
    const parts = lastRender();
    expect(parts.map((p) => p.name)).toEqual([
      N.houseShells,
      N.houseRoofs,
      N.houseWindows,
      N.pineTrunks,
      N.pineClumps,
      N.pineSnowCaps,
      N.lampPosts,
      N.lampHeads,
      N.villagerBodies,
      N.villagerHeads,
      N.villagerHats,
    ]);
    const shell = byName(N.houseShells)!;
    expect(shell.part).toBe(VILLAGE_HOUSE_BODY_PARTS.FULL);
    expect(shell.materialKind).toBe("standard");
    expect(byName(N.houseRoofs)!.part).toBe(CHRISTMAS_SNOWY_ROOF_PART);
    expect(byName(N.pineClumps)!.part).toBe(CHRISTMAS_PINE_PARTS.FULL.clump);
    expect(byName(N.villagerBodies)!.transforms).toHaveLength(6);
    expect(byName(N.villagerHeads)!.transforms).toHaveLength(6);
    expect(byName(N.villagerHats)!.transforms).toHaveLength(3);
    expect(byName(N.villagerHats)!.part).toBe(VILLAGER_PARTS.hat);
    expect(parts.every((p) => p.shadows === true)).toBe(true);
    expect(parts.filter((p) => p.name !== N.houseShells).every((p) => p.materialKind === "standard")).toBe(true);
    expect(rec.props.at(-1)).toEqual({ visible: true, shadows: true });
  });

  it("CV-T2 LOW: the lite shell on the Lambert program, LIGHT pines, no villagers, no shadows", () => {
    useDeviceStore.setState({ qualityTier: "LOW" });
    render(<ChristmasVillage visible shadows />);
    const parts = lastRender();
    expect(parts).toHaveLength(8);
    const shell = byName(N.houseShells)!;
    expect(shell.part).toBe(VILLAGE_HOUSE_BODY_PARTS.LITE);
    expect(shell.materialKind).toBe("lambert");
    expect(byName(N.pineTrunks)!.part).toBe(CHRISTMAS_PINE_PARTS.LIGHT.trunk);
    expect(byName(N.pineClumps)!.part).toBe(CHRISTMAS_PINE_PARTS.LIGHT.clump);
    expect(byName(N.pineSnowCaps)!.part).toBe(CHRISTMAS_PINE_PARTS.LIGHT.snowCap);
    expect(parts.some((p) => p.name.startsWith("christmas-village-villager"))).toBe(false);
    expect(parts.every((p) => p.shadows === false)).toBe(true);
    expect(rec.props.at(-1)).toEqual({ visible: true, shadows: false });
  });

  it("CV-T3 MEDIUM: 4 villagers with 2 hats", () => {
    useDeviceStore.setState({ qualityTier: "MEDIUM" });
    render(<ChristmasVillage visible shadows />);
    expect(byName(N.villagerBodies)!.transforms).toHaveLength(4);
    expect(byName(N.villagerHats)!.transforms).toHaveLength(2);
    expect(lastRender().every((p) => p.shadows === false)).toBe(true); // MEDIUM has no shadows
  });

  it("CV-T4 windows and lamp heads follow the light preset", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    for (const preset of ["NIGHT", "DAY"] as const) {
      cleanup();
      rec.parts.length = 0;
      useDeviceStore.setState({ lightPresetChoice: preset });
      render(<ChristmasVillage visible shadows />);
      expect(byName(N.houseWindows)!.emissiveIntensity, preset).toBe(VILLAGE_LIGHTS[preset].windowEmissiveIntensity);
      expect(byName(N.lampHeads)!.emissiveIntensity, preset).toBe(VILLAGE_LIGHTS[preset].lanternEmissiveIntensity);
      expect(byName(N.pineTrunks)!.emissiveIntensity).toBeUndefined();
    }
  });

  it("CV-T5 reduced motion changes nothing and nothing animates", () => {
    useDeviceStore.setState({ qualityTier: "HIGH", reducedMotion: false });
    render(<ChristmasVillage visible shadows />);
    const plain = lastRender();
    cleanup();
    rec.parts.length = 0;
    useDeviceStore.setState({ reducedMotion: true });
    render(<ChristmasVillage visible shadows />);
    const reduced = lastRender();
    expect(reduced).toHaveLength(plain.length);
    reduced.forEach((p, i) => expect(p).toEqual(plain[i]));
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  it("CV-T6 hidden: the root group is invisible and the props are told so; transforms keep their references", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    const view = render(<ChristmasVillage visible={false} shadows />);
    const root = () => view.container.querySelector(`group[name="${N.root}"]`)!;
    expect(reactPropsOf(root()).visible).toBe(false);
    expect(rec.props.at(-1)).toEqual({ visible: false, shadows: true });
    const before = byName(N.houseShells)!.transforms;
    view.rerender(<ChristmasVillage visible shadows />);
    expect(reactPropsOf(root()).visible).toBe(true);
    expect(byName(N.houseShells)!.transforms).toBe(before);
    expect(rec.props.at(-1)).toEqual({ visible: true, shadows: true });
  });
});

describe("ChristmasVillage pine meshes (MFW-114)", () => {
  it("CVL1 the pine clump and snow cap draws get meshRef = pineMeshes.clumps / .snowCaps; the other draws get none", () => {
    useDeviceStore.setState({ qualityTier: "HIGH" });
    const pineMeshes = { clumps: { current: null }, snowCaps: { current: null } };
    render(<ChristmasVillage visible shadows pineMeshes={pineMeshes} />);
    expect(byName(N.pineClumps)?.meshRef).toBe(pineMeshes.clumps);
    expect(byName(N.pineSnowCaps)?.meshRef).toBe(pineMeshes.snowCaps);
    const others = lastRender().filter((p) => p.name !== N.pineClumps && p.name !== N.pineSnowCaps);
    expect(others.length).toBeGreaterThan(0);
    for (const p of others) expect(p.meshRef, p.name).toBeUndefined();
  });
});
