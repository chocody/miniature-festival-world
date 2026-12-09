import { cleanup, fireEvent, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Matrix4 } from "three";
import { CHRISTMAS_PLAZA } from "@/config/events/christmas.look.config";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_STAR_HEIGHT, CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { growingTreeLayout, trunkBasePropAnchor, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { useDeviceStore } from "@/store/useDeviceStore";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "./christmasSceneNames";
import { christmasTreeDrawCalls, type ChristmasTreeAssets } from "./christmasTreeMeshes";
import { ChristmasTreeScene, GIFT_PILE_ANCHOR_POSITION } from "./ChristmasTreeScene";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

// MFW-105: the village is recorded, not rendered (its own tests cover it).
const village = vi.hoisted(() => ({ calls: [] as { visible: boolean; shadows: boolean; pineMeshes?: unknown }[] }));
vi.mock("@/components/models/christmas/ChristmasVillage", () => ({
  ChristmasVillage: (p: { visible: boolean; shadows: boolean; pineMeshes?: unknown }) => {
    village.calls.push(p);
    return null;
  },
}));

const created = vi.hoisted(() => ({ assets: [] as ChristmasTreeAssets[] }));
vi.mock("./christmasTreeMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasTreeMeshes")>();
  return {
    ...actual,
    createChristmasTreeAssets: (...args: Parameters<typeof actual.createChristmasTreeAssets>) => {
      const a = actual.createChristmasTreeAssets(...args);
      // The jsdom markup writes `<primitive object>` as String(object): name each mesh so a test can find its primitive.
      for (const o of [a.trunk, a.crown, a.skirt, a.star, a.ground, a.ringPath]) o.toString = () => o.name;
      created.assets.push(a);
      return a;
    },
  };
});

const layoutOf = (n: number, b: number): GrowingTreeLayout =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);

beforeEach(() => {
  created.assets.length = 0;
  village.calls.length = 0;
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});
afterEach(() => cleanup());

/** Counts dispose events of every geometry, material and the skirt mesh of an asset set. */
function watchDispose(a: ChristmasTreeAssets) {
  const counts = { geometries: [0, 0, 0, 0, 0, 0], materials: [0, 0, 0, 0, 0], skirt: 0 };
  a.geometries.forEach((g, i) => g.addEventListener("dispose", () => (counts.geometries[i] += 1)));
  a.materials.forEach((m, i) => m.addEventListener("dispose", () => (counts.materials[i] += 1)));
  a.skirt.addEventListener("dispose", () => (counts.skirt += 1));
  return counts;
}

describe("ChristmasTreeScene (MFW-100)", () => {
  it.each([
    [1, 1],
    [3, 3],
    [12, 12],
    [12, 1],
    [12, 6],
    [250, 250],
  ])("TS1 N%i band %i: one primitive per draw call", (n, b) => {
    const layout = layoutOf(n, b);
    const { container } = render(<ChristmasTreeScene layout={layout} shadows />);
    expect(container.querySelectorAll("primitive")).toHaveLength(christmasTreeDrawCalls(layout));
    const a = created.assets[0];
    const objects = [a.ground, a.trunk].filter(() => layout.baseMounted);
    expect(objects.every((o) => o.name.length > 0)).toBe(true);
    expect(container.querySelectorAll(`group[name="${CHRISTMAS_SCENE_OBJECT_NAMES.giftPileAnchor}"]`)).toHaveLength(
      layout.baseMounted ? 1 : 0,
    );
    expect(christmasTreeDrawCalls(layout)).toBeLessThanOrEqual(6); // MFW-102: + the plaza ring path with the base
  });

  it("TS2 one skirt instance per mounted skirt tier at its base Y", () => {
    for (const [n, b] of [
      [12, 12],
      [12, 6],
      [3, 3],
    ] as const) {
      cleanup();
      created.assets.length = 0;
      const layout = layoutOf(n, b);
      render(<ChristmasTreeScene layout={layout} shadows />);
      const { skirt } = created.assets[0];
      expect(skirt.count).toBe(layout.skirtTierBaseYs.length);
      const m = new Matrix4();
      layout.skirtTierBaseYs.forEach((y, i) => {
        skirt.getMatrixAt(i, m);
        expect(m.elements[13]).toBe(y);
      });
    }
  });

  it("TS3 crown at the crown base, star on top of tier 0, trunk and ground at groundY", () => {
    const layout = layoutOf(3, 3);
    render(<ChristmasTreeScene layout={layout} shadows />);
    const a = created.assets[0];
    expect(a.crown.position.y).toBe(layout.crownBaseY);
    expect(a.star.position.y).toBe(layout.treeTopY + CHRISTMAS_STAR_HEIGHT / 2);
    expect(a.trunk.position.y).toBe(CHRISTMAS_TREE.groundY);
    expect(a.ground.position.y).toBe(CHRISTMAS_TREE.groundY);
    expect(r3f.invalidate).toHaveBeenCalled();
  });

  it("TS4 the gift-pile anchor is the same for 1 and 12 bands", () => {
    const want = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
    expect(GIFT_PILE_ANCHOR_POSITION).toEqual([want.x, want.y, want.z]);
    const read = (n: number) => {
      cleanup();
      const { container } = render(<ChristmasTreeScene layout={layoutOf(n, n)} shadows />);
      return container.querySelector(`group[name="${CHRISTMAS_SCENE_OBJECT_NAMES.giftPileAnchor}"]`)!.getAttribute("position");
    };
    const one = read(1);
    expect(read(12)).toBe(one);
    expect(one).toBe([want.x, want.y, want.z].join(","));
  });

  it("TS5 unmount disposes 6 geometries, 5 materials and the skirt exactly once; a band change creates no second set", () => {
    const { rerender, unmount } = render(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows />);
    expect(created.assets).toHaveLength(1);
    const a = created.assets[0];
    expect(a.geometries).toHaveLength(6);
    expect(a.materials).toHaveLength(5);
    const counts = watchDispose(a);
    rerender(<ChristmasTreeScene layout={layoutOf(12, 11)} shadows />);
    expect(created.assets).toHaveLength(1);
    expect(counts.skirt).toBe(0);
    unmount();
    expect(counts).toEqual({ geometries: [1, 1, 1, 1, 1, 1], materials: [1, 1, 1, 1, 1], skirt: 1 });
  });

  it("TS5b StrictMode: the real unmount still disposes the kept asset set (no latch after the simulated unmount)", () => {
    const layout = layoutOf(12, 12);
    const { unmount } = render(
      <StrictMode>
        <ChristmasTreeScene layout={layout} shadows />
      </StrictMode>,
    );
    // The kept set is the one the layout was applied to (StrictMode may build and drop a second memo result).
    const kept = created.assets.filter((x) => x.skirt.count === layout.skirtTierBaseYs.length);
    expect(kept).toHaveLength(1);
    const counts = watchDispose(kept[0]);
    unmount();
    for (const n of [...counts.geometries, ...counts.materials, counts.skirt]) expect(n).toBeGreaterThanOrEqual(1);
  });

  it("TS6 the markup is identical under reduced motion (nothing animates)", () => {
    const layout = layoutOf(3, 3);
    const plain = render(<ChristmasTreeScene layout={layout} shadows />).container.innerHTML;
    cleanup();
    useDeviceStore.setState({ reducedMotion: true });
    const reduced = render(<ChristmasTreeScene layout={layout} shadows />).container.innerHTML;
    expect(reduced).toBe(plain);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  it("TS7 the tree casts and the snow receives shadows only when the tier has them", () => {
    const layout = layoutOf(3, 3);
    const { rerender } = render(<ChristmasTreeScene layout={layout} shadows={false} />);
    expect(created.assets).toHaveLength(1);
    const a = created.assets[0];
    const flags = () => [a.trunk.castShadow, a.crown.castShadow, a.skirt.castShadow, a.star.castShadow, a.ground.receiveShadow];
    expect(flags()).toEqual([false, false, false, false, false]);
    expect(a.ground.castShadow).toBe(false);
    rerender(<ChristmasTreeScene layout={layout} shadows />);
    expect(flags()).toEqual([true, true, true, true, true]);
    expect(a.ground.castShadow).toBe(false);
    rerender(<ChristmasTreeScene layout={layout} shadows={false} />);
    expect(flags()).toEqual([false, false, false, false, false]);
    expect(created.assets).toHaveLength(1);
  });

  it("TS8 the plaza ring path mounts with the ground at groundY + liftY and receives shadows with the tier (MFW-102)", () => {
    const ringSelector = `primitive[object="${CHRISTMAS_SCENE_OBJECT_NAMES.ringPath}"]`;
    const groundSelector = `primitive[object="${CHRISTMAS_SCENE_OBJECT_NAMES.ground}"]`;
    const full = render(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows={false} />);
    expect(full.container.querySelectorAll(ringSelector)).toHaveLength(1);
    expect(full.container.querySelectorAll(groundSelector)).toHaveLength(1);
    const a = created.assets[0];
    expect(a.ringPath.position.y).toBe(CHRISTMAS_TREE.groundY + CHRISTMAS_PLAZA.ringPath.liftY);
    expect([a.ringPath.receiveShadow, a.ringPath.castShadow]).toEqual([false, false]);
    full.rerender(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows />);
    expect([a.ringPath.receiveShadow, a.ringPath.castShadow]).toEqual([true, false]);
    full.rerender(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows={false} />);
    expect([a.ringPath.receiveShadow, a.ringPath.castShadow]).toEqual([false, false]);
    cleanup();
    const top = render(<ChristmasTreeScene layout={layoutOf(12, 1)} shadows />);
    expect(layoutOf(12, 1).baseMounted).toBe(false);
    expect(top.container.querySelectorAll(ringSelector)).toHaveLength(0);
    expect(top.container.querySelectorAll(groundSelector)).toHaveLength(0);
  });

  it("TS9 MFW-105: one village, shown only with the tree base; shadows passed through", () => {
    const base = render(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows />);
    expect(village.calls.at(-1)).toEqual({ visible: true, shadows: true });
    base.rerender(<ChristmasTreeScene layout={layoutOf(12, 12)} shadows={false} />);
    expect(village.calls.at(-1)).toEqual({ visible: true, shadows: false });
    base.rerender(<ChristmasTreeScene layout={layoutOf(12, 1)} shadows={false} />);
    expect(village.calls.at(-1)).toEqual({ visible: false, shadows: false });
    expect(new Set(village.calls.map((c) => typeof c.visible))).toEqual(new Set(["boolean"]));
  });
});

describe("ChristmasTreeScene rise group (MFW-109)", () => {
  it("TS9 skirt, crown, star and children rise with the tree; trunk, ground, ring path and gift pile stay outside", () => {
    const { container } = render(
      <ChristmasTreeScene layout={layoutOf(3, 3)} shadows>
        <group name="probe-child" />
      </ChristmasTreeScene>,
    );
    const groups = container.querySelectorAll(`group[name="${CHRISTMAS_SCENE_OBJECT_NAMES.riseGroup}"]`);
    expect(groups).toHaveLength(1);
    const rise = groups[0];
    const prim = (name: string) => container.querySelector(`primitive[object="${name}"]`);
    for (const name of [CHRISTMAS_SCENE_OBJECT_NAMES.skirt, CHRISTMAS_SCENE_OBJECT_NAMES.crown, CHRISTMAS_SCENE_OBJECT_NAMES.star]) {
      const el = prim(name);
      expect(el).not.toBeNull();
      expect(rise.contains(el)).toBe(true);
    }
    const child = container.querySelector('group[name="probe-child"]');
    expect(child).not.toBeNull();
    expect(rise.contains(child)).toBe(true);
    for (const name of [CHRISTMAS_SCENE_OBJECT_NAMES.trunk, CHRISTMAS_SCENE_OBJECT_NAMES.ground, CHRISTMAS_SCENE_OBJECT_NAMES.ringPath]) {
      const el = prim(name);
      expect(el).not.toBeNull();
      expect(rise.contains(el)).toBe(false);
    }
    const gift = container.querySelector(`group[name="${CHRISTMAS_SCENE_OBJECT_NAMES.giftPileAnchor}"]`);
    expect(gift).not.toBeNull();
    expect(rise.contains(gift)).toBe(false);
  });
});

describe("ChristmasTreeScene plaza taps (MFW-114)", () => {
  const prim = (container: HTMLElement, name: string) => container.querySelector(`primitive[object="${name}"]`)!;
  const body = [
    CHRISTMAS_SCENE_OBJECT_NAMES.trunk,
    CHRISTMAS_SCENE_OBJECT_NAMES.skirt,
    CHRISTMAS_SCENE_OBJECT_NAMES.crown,
    CHRISTMAS_SCENE_OBJECT_NAMES.star,
  ];

  it("TS10 the ground calls onGroundClick and the trunk / skirt / crown / star call onTreeBodyClick; without the prop, neither", () => {
    const plazaTaps = { onGroundClick: vi.fn(), onTreeBodyClick: vi.fn() };
    const { container, unmount } = render(<ChristmasTreeScene layout={layoutOf(3, 3)} shadows plazaTaps={plazaTaps} />);
    fireEvent.click(prim(container, CHRISTMAS_SCENE_OBJECT_NAMES.ground));
    expect(plazaTaps.onGroundClick).toHaveBeenCalledTimes(1);
    expect(plazaTaps.onTreeBodyClick).not.toHaveBeenCalled();
    for (const name of body) fireEvent.click(prim(container, name));
    expect(plazaTaps.onTreeBodyClick).toHaveBeenCalledTimes(body.length);
    expect(plazaTaps.onGroundClick).toHaveBeenCalledTimes(1);
    unmount();

    plazaTaps.onGroundClick.mockClear();
    plazaTaps.onTreeBodyClick.mockClear();
    const plain = render(<ChristmasTreeScene layout={layoutOf(3, 3)} shadows />);
    for (const name of [CHRISTMAS_SCENE_OBJECT_NAMES.ground, ...body]) fireEvent.click(prim(plain.container, name));
    expect(plazaTaps.onGroundClick).not.toHaveBeenCalled();
    expect(plazaTaps.onTreeBodyClick).not.toHaveBeenCalled();
  });

  it("TS11 the village receives pineMeshes (the same object)", () => {
    const pineMeshes = { clumps: { current: null }, snowCaps: { current: null } };
    render(<ChristmasTreeScene layout={layoutOf(3, 3)} shadows pineMeshes={pineMeshes} />);
    expect(village.calls.at(-1)?.pineMeshes).toBe(pineMeshes);
  });
});
