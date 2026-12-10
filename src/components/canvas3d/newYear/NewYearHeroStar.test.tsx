import { act, cleanup, render } from "@testing-library/react";
import { Group } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { CUSTOMIZE_ROTATE_STEP_RADIANS, CUSTOMIZE_ZOOM_STEP_SCALE } from "@/config/interaction.config";
import { createHeroViewControl } from "@/core/interaction/heroView";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NewYearHeroStar } from "./NewYearHeroStar";
import { NEW_YEAR_HERO_OBJECT_NAME } from "./newYearHero";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useFrame: r3f.useFrame,
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true }, true);
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
});
afterEach(cleanup);

const never: StarDesignLoad = () => new Promise(() => {});
const HERO = `primitive[name="${NEW_YEAR_HERO_OBJECT_NAME}"]`;
type Design = "star_classic_01" | "star_sparkle_01" | "star_comet_01";

function mount(overrides: { design?: Design; load?: StarDesignLoad; control?: ReturnType<typeof createHeroViewControl> } = {}) {
  const control = overrides.control ?? createHeroViewControl();
  const group = new Group();
  const load = overrides.load ?? vi.fn<StarDesignLoad>(never);
  const ui = (design: Design) => <NewYearHeroStar design={design} control={control} loadDesign={load} group={group} />;
  const utils = render(ui(overrides.design ?? "star_sparkle_01"));
  return { ...utils, control, group, load, ui };
}

describe("NewYearHeroStar (MFW-140)", () => {
  it("NH1 renders one hero; the sparkle needs no load, the classic loads the full LOD, a design change re-requests", () => {
    const sparkle = mount();
    expect(sparkle.container.querySelectorAll(HERO)).toHaveLength(1);
    expect(sparkle.load).not.toHaveBeenCalled();
    sparkle.unmount();
    const { load, rerender, ui } = mount({ design: "star_classic_01" });
    expect(load).toHaveBeenCalledWith("star_classic_01", "full");
    rerender(ui("star_sparkle_01"));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("NH2 the group sits at the hero anchor (MFW-135)", () => {
    const { group } = mount();
    expect(group.position.toArray()).toEqual([0, 3.2, 2]);
  });

  it("NH3 rotate and zoom pose the group and invalidate; a stale view is reset on mount", () => {
    const control = createHeroViewControl();
    control.rotate(1);
    const { group } = mount({ control });
    expect(group.rotation.y).toBe(0);
    r3f.invalidate.mockClear();
    act(() => control.rotate(1));
    expect(group.rotation.y).toBeCloseTo(CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
    expect(r3f.invalidate).toHaveBeenCalled();
    act(() => control.zoom(1));
    expect(group.scale.x).toBeCloseTo(NEW_YEAR_HERO.baseScale * CUSTOMIZE_ZOOM_STEP_SCALE, 12);
  });

  it("NH4 after unmount the control no longer invalidates", () => {
    const { control, unmount } = mount();
    unmount();
    r3f.invalidate.mockClear();
    control.rotate(1);
    expect(r3f.invalidate).not.toHaveBeenCalled();
  });

  it("NH5 no frame callback exists, in either motion setting (rotate and zoom are instant)", () => {
    for (const reducedMotion of [false, true]) {
      useDeviceStore.setState({ reducedMotion });
      const { control, group, unmount } = mount();
      act(() => control.rotate(1));
      expect(group.rotation.y).toBeCloseTo(CUSTOMIZE_ROTATE_STEP_RADIANS, 12);
      unmount();
    }
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });
});
