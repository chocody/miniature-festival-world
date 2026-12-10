import { act, cleanup, render } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstancedMesh } from "three";
import { CHRISTMAS_SNOWFALL, CHRISTMAS_SNOWFALL_LOOK } from "@/config/events/christmas.snow.config";
import { CHRISTMAS_SNOW_TIERS, type QualityTier } from "@/config/performance.config";
import type { LightPresetId } from "@/config/look.config";
import { createMoteFrameOut } from "@/core/world/moteFan";
import { prepareSnowFlakeAnchors, snowFlakeFrameInto } from "@/core/world/snowfall";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useIdleRedraw } from "../idleRedraw";
import { ChristmasSnow, type SnowFrameTick } from "./ChristmasSnow";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));
vi.mock("../idleRedraw", () => ({ useIdleRedraw: vi.fn() }));

const created = vi.hoisted(() => ({ meshes: [] as InstancedMesh[] }));
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class RecordingInstancedMesh extends actual.InstancedMesh {
    constructor(...args: ConstructorParameters<typeof actual.InstancedMesh>) {
      super(...args);
      created.meshes.push(this);
    }
  }
  return { ...actual, InstancedMesh: RecordingInstancedMesh };
});

const section = () => document.querySelector("section")!;
const idleArgs = () => vi.mocked(useIdleRedraw).mock.calls.map((c) => c[0]);
const lastIdle = () => idleArgs().at(-1);
const y0 = (m: InstancedMesh) => m.instanceMatrix.array[13];

interface Props {
  tier: QualityTier;
  reducedMotion: boolean;
  visible?: boolean;
  preset?: LightPresetId;
}
function mount(initial: Props) {
  const tickRef = createRef<SnowFrameTick | null>() as RefObject<SnowFrameTick | null>;
  const sectionRef = createRef<HTMLElement>() as RefObject<HTMLElement | null>;
  const ui = (p: Props) => {
    useDeviceStore.setState({ qualityTier: p.tier, reducedMotion: p.reducedMotion });
    return (
      <section ref={sectionRef}>
        <ChristmasSnow
          visible={p.visible ?? true}
          lightPreset={p.preset ?? "NIGHT"}
          tickRef={tickRef}
          sectionRef={sectionRef}
        />
      </section>
    );
  };
  const view = render(ui(initial));
  return { tickRef, rerender: (p: Props) => view.rerender(ui(p)), unmount: () => view.unmount(), container: view.container };
}
const tickAt = (tickRef: RefObject<SnowFrameTick | null>, t: number) => {
  let r = true;
  act(() => {
    r = tickRef.current!(t);
  });
  return r;
};

beforeEach(() => {
  created.meshes.length = 0;
  vi.mocked(useIdleRedraw).mockClear();
  r3f.invalidate.mockClear();
});
afterEach(cleanup);

describe("ChristmasSnow (MFW-123)", () => {
  it("SN1 falling", () => {
    const m = mount({ tier: "HIGH", reducedMotion: false });
    expect(created.meshes).toHaveLength(1);
    const mesh = created.meshes[0];
    expect(mesh.count).toBe(CHRISTMAS_SNOW_TIERS.HIGH.flakeCount);
    expect(section().dataset.snowfall).toBe("falling");
    expect(lastIdle()).toBe(CHRISTMAS_SNOW_TIERS.HIGH.idleRedrawIntervalMs);
    expect(tickAt(m.tickRef, 1000)).toBe(false);
    const a = y0(mesh);
    expect(tickAt(m.tickRef, 4000)).toBe(false);
    expect(y0(mesh)).not.toBe(a);
  });

  it("SN2 static under reduced motion", () => {
    const m = mount({ tier: "HIGH", reducedMotion: true });
    const mesh = created.meshes[0];
    expect(mesh.count).toBe(CHRISTMAS_SNOW_TIERS.HIGH.flakeCount);
    expect(section().dataset.snowfall).toBe("static");
    expect(lastIdle()).toBeNull();
    const copy = Array.from(mesh.instanceMatrix.array);
    tickAt(m.tickRef, 1000);
    tickAt(m.tickRef, 9000);
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(copy);
    const anchors = prepareSnowFlakeAnchors(mesh.count, CHRISTMAS_SNOWFALL);
    expect(y0(mesh)).toBeCloseTo(snowFlakeFrameInto(anchors[0], 0, false, 0, CHRISTMAS_SNOWFALL, createMoteFrameOut()).y, 6);
  });

  it("SN3 none on LOW", () => {
    const m = mount({ tier: "LOW", reducedMotion: false });
    expect(created.meshes).toHaveLength(0);
    expect(m.container.querySelector("primitive")).toBeNull();
    expect(section().dataset.snowfall).toBe("off");
    expect(tickAt(m.tickRef, 1000)).toBe(false);
    expect(lastIdle()).toBeNull();
  });

  it("SN4 dispose on tier change and unmount", () => {
    const m = mount({ tier: "HIGH", reducedMotion: false });
    const first = created.meshes[0];
    const spies = [vi.spyOn(first.geometry, "dispose"), vi.spyOn(first.material as { dispose(): void }, "dispose"), vi.spyOn(first, "dispose")];
    m.rerender({ tier: "MEDIUM", reducedMotion: false });
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
    expect(created.meshes).toHaveLength(2);
    const second = created.meshes[1];
    expect(second.count).toBe(CHRISTMAS_SNOW_TIERS.MEDIUM.flakeCount);
    const spies2 = [vi.spyOn(second.geometry, "dispose"), vi.spyOn(second.material as { dispose(): void }, "dispose"), vi.spyOn(second, "dispose")];
    m.rerender({ tier: "LOW", reducedMotion: false });
    for (const s of spies2) expect(s).toHaveBeenCalledTimes(1);
    expect(created.meshes).toHaveLength(2);

    m.unmount();
    const n = mount({ tier: "MEDIUM", reducedMotion: false });
    const third = created.meshes.at(-1)!;
    const spies3 = [vi.spyOn(third.geometry, "dispose"), vi.spyOn(third, "dispose")];
    n.unmount();
    for (const s of spies3) expect(s).toHaveBeenCalledTimes(1);
    expect(n.tickRef.current).toBeNull();
    expect(document.querySelector("[data-snowfall]")).toBeNull();
  });

  it("SN5 a preset change recolours the same mesh", () => {
    const m = mount({ tier: "HIGH", reducedMotion: false, preset: "DAY" });
    const mesh = created.meshes[0];
    m.rerender({ tier: "HIGH", reducedMotion: false, preset: "NIGHT" });
    expect(created.meshes).toHaveLength(1);
    expect((mesh.material as unknown as { color: { getHexString(): string } }).color.getHexString().toUpperCase()).toBe(
      CHRISTMAS_SNOWFALL_LOOK.NIGHT.color.slice(1),
    );
  });

  it("SN6 gates", () => {
    const hidden = mount({ tier: "HIGH", reducedMotion: false, visible: false });
    const mesh = created.meshes[0];
    expect(mesh.visible).toBe(false);
    expect(lastIdle()).toBeNull();
    const copy = Array.from(mesh.instanceMatrix.array);
    tickAt(hidden.tickRef, 5000);
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(copy);
    cleanup();
  });
  it("SN7 (MFW-157, MFW-160) the snow falls in every flow state on HIGH and MEDIUM; LOW and reduced motion stay off", () => {
    for (const tier of ["HIGH", "MEDIUM"] as const) {
      vi.mocked(useIdleRedraw).mockClear();
      const shown = mount({ tier, reducedMotion: false });
      expect(lastIdle()).toBe(CHRISTMAS_SNOW_TIERS[tier].idleRedrawIntervalMs);
      const mesh = created.meshes.at(-1)!;
      const a = y0(mesh);
      tickAt(shown.tickRef, 5000);
      expect(y0(mesh)).not.toBe(a);
      cleanup();
    }
    for (const p of [
      { tier: "LOW", reducedMotion: false },
      { tier: "HIGH", reducedMotion: true },
    ] as const) {
      vi.mocked(useIdleRedraw).mockClear();
      mount(p);
      expect(lastIdle()).toBeNull();
      cleanup();
    }
  });
});
