import { act, cleanup, render } from "@testing-library/react";
import { Group } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrnamentDesignLoad } from "@/components/models/christmas/ornamentDesignLoader";
import { CHRISTMAS_HERO } from "@/config/events/christmas.hero.config";
import { CUSTOMIZE_ROTATE_STEP_RADIANS, CUSTOMIZE_ZOOM_STEP_SCALE } from "@/config/interaction.config";
import { createHeroViewControl } from "@/core/interaction/heroView";
import { useDeviceStore } from "@/store/useDeviceStore";
import { ChristmasHeroOrnament } from "./ChristmasHeroOrnament";
import { CHRISTMAS_HERO_OBJECT_NAME, christmasHeroPosition } from "./christmasHero";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useFrame: () => {},
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true }, true);
  r3f.invalidate.mockClear();
});
afterEach(cleanup);

const never: OrnamentDesignLoad = () => new Promise(() => {});
const HERO = `primitive[name="${CHRISTMAS_HERO_OBJECT_NAME}"]`;

function mount(overrides: { design?: "stocking_01" | "bow_01"; focusY?: number; load?: OrnamentDesignLoad; control?: ReturnType<typeof createHeroViewControl> } = {}) {
  const control = overrides.control ?? createHeroViewControl();
  const group = new Group();
  const load = overrides.load ?? vi.fn<OrnamentDesignLoad>(never);
  const ui = (design: "stocking_01" | "bow_01", focusY: number) => (
    <ChristmasHeroOrnament design={design} focusY={focusY} control={control} loadDesign={load} group={group} />
  );
  const utils = render(ui(overrides.design ?? "stocking_01", overrides.focusY ?? 2));
  return { ...utils, control, group, load, ui };
}

describe("ChristmasHeroOrnament (MFW-106)", () => {
  it("HO1 renders the hero and loads the full LOD of the design, following a design change", () => {
    const { container, load, rerender, ui } = mount();
    expect(container.querySelectorAll(HERO)).toHaveLength(1);
    expect(load).toHaveBeenCalledWith("stocking_01", "full");
    rerender(ui("bow_01", 2));
    expect(load).toHaveBeenCalledWith("bow_01", "full");
  });

  it("HO2 positions the group from the focus and follows it", () => {
    const { group, rerender, ui } = mount({ focusY: 2 });
    expect(group.position.toArray()).toEqual([...christmasHeroPosition(2)]);
    rerender(ui("stocking_01", 5));
    expect(group.position.toArray()).toEqual([...christmasHeroPosition(5)]);
  });

  it("HO3 rotate and zoom pose the group and invalidate; a stale view is reset on mount", () => {
    const control = createHeroViewControl();
    control.rotate(1);
    const { group } = mount({ control });
    expect(group.rotation.y).toBe(0);
    r3f.invalidate.mockClear();
    act(() => control.rotate(1));
    expect(group.rotation.y).toBeCloseTo(CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
    expect(r3f.invalidate).toHaveBeenCalled();
    act(() => control.zoom(1));
    expect(group.scale.x).toBeCloseTo(CHRISTMAS_HERO.baseScale * CUSTOMIZE_ZOOM_STEP_SCALE, 12);
  });

  it("HO4 reduced motion: the same pose, synchronously", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { group, control } = mount();
    act(() => control.rotate(1));
    act(() => control.zoom(1));
    expect(group.rotation.y).toBeCloseTo(CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
    expect(group.scale.x).toBeCloseTo(CHRISTMAS_HERO.baseScale * CUSTOMIZE_ZOOM_STEP_SCALE, 12);
  });

  it("HO5 after unmount the control no longer invalidates", () => {
    const { control, unmount } = mount();
    unmount();
    r3f.invalidate.mockClear();
    control.rotate(1);
    expect(r3f.invalidate).not.toHaveBeenCalled();
  });
});
