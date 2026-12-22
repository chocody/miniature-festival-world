import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrthographicCamera } from "three";
import { CHRISTMAS_GUIDING_STAR_PATH as PATH, CHRISTMAS_GUIDING_STAR_TRAIL as TRAIL } from "@/config/events/christmas.guidingStar.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { applyTreeGrowthToRig, createTreeRiseState, startTreeRise, treeGrowthRise } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, treeTopY } from "@/core/camera/treeRig";
import { slotsOfBand, treeCoordToWorld } from "@/core/world/growingTree";
import { useDeviceStore } from "@/store/useDeviceStore";
import {
  ChristmasGuidingStar,
  type ChristmasGuidingStarHandle,
  type ChristmasGuidingStarProps,
  type GuidingStarFrameTick,
} from "./ChristmasGuidingStar";
import { CHRISTMAS_TREE_BAND_METRICS as M } from "./christmasCamera";
import type { GuidingStarMesh } from "./guidingStarMesh";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));
const created = vi.hoisted(() => ({ meshes: [] as GuidingStarMesh[] }));
vi.mock("./guidingStarMesh", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./guidingStarMesh")>();
  return {
    ...actual,
    createGuidingStarMesh: (sparkles: number) => {
      const m = actual.createGuidingStarMesh(sparkles);
      created.meshes.push(m);
      return m;
    },
  };
});

const BAND = 3;
const [FRONT, OTHER] = [slotsOfBand(CHRISTMAS_TREE, BAND)[0], slotsOfBand(CHRISTMAS_TREE, BAND)[3]];
const FRAME = 16;
/** Longer than any flight with its landing and burst. */
const LONG = PATH.flightMs + PATH.landMs + TRAIL.lifeMs + TRAIL.burstLifeMs + 500;

beforeEach(() => {
  created.meshes.length = 0;
  r3f.invalidate.mockClear();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), qualityTier: "HIGH" }, true);
});
afterEach(() => cleanup());

function mount(over: Partial<ChristmasGuidingStarProps> = {}) {
  const camera = new OrthographicCamera(-195, 195, 422, -422, 1, 100);
  camera.zoom = 80;
  const rig = createTreeRigState(bandFocusDepth(M, BAND, BAND));
  const rise = createTreeRiseState();
  const handleRef = createRef<ChristmasGuidingStarHandle>();
  const tickRef = createRef<GuidingStarFrameTick>();
  const section = document.createElement("section");
  const props: ChristmasGuidingStarProps = {
    enabled: true,
    bandCount: BAND,
    lightPreset: "NIGHT",
    getRig: () => rig,
    getRise: () => rise,
    getCamera: () => camera,
    handleRef,
    tickRef,
    sectionRef: { current: section },
    ...over,
  };
  const view = render(<ChristmasGuidingStar {...props} />);
  let now = 1_000;
  return {
    rig,
    rise,
    section,
    view,
    props,
    handle: () => handleRef.current!,
    tick: (flying = false) => tickRef.current!((now += FRAME), flying),
    /** Ticks until nothing shows or `ms` passed; returns how many frames ran. */
    run(ms: number, until: () => boolean = () => false) {
      let frames = 0;
      while (frames * FRAME < ms && !until() && this.tick()) frames++;
      return frames;
    },
  };
}
const mesh = () => created.meshes.at(-1)!;

describe("ChristmasGuidingStar (MFW-170)", () => {
  it("CG1 idle: no frame callback, no frames, nothing drawn", () => {
    const s = mount();
    r3f.invalidate.mockClear();
    for (let i = 0; i < 3; i++) expect(s.tick()).toBe(false);
    expect(r3f.useFrame).not.toHaveBeenCalled();
    expect(r3f.invalidate).not.toHaveBeenCalled();
    expect(mesh().mesh.visible).toBe(false);
  });

  it("CG2 it leads, calls back once on landing, bursts, and stops asking for frames", () => {
    const s = mount();
    const onArrive = vi.fn(() => expect(s.handle().isLeading()).toBe(false));
    r3f.invalidate.mockClear();
    s.handle().leadTo(FRONT, onArrive);
    expect(r3f.invalidate).toHaveBeenCalledTimes(1);
    expect([s.section.dataset.guidingStar, s.handle().isLeading()]).toEqual(["lead", true]);
    s.run(LONG, () => onArrive.mock.calls.length > 0);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(s.section.dataset).toMatchObject({ guidingStar: "idle", guidingStarLandings: "1" });
    expect(mesh().mesh.geometry.instanceCount).toBeGreaterThan(10); // the burst
    const frames = s.run(LONG);
    expect(frames).toBeGreaterThan(10);
    expect(frames * FRAME).toBeLessThan(LONG);
    expect(s.tick()).toBe(false);
    expect(mesh().mesh.visible).toBe(false);
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it("CG3 a second leadTo turns the same star: only the newest call arrives, once", () => {
    const s = mount();
    const first = vi.fn();
    const second = vi.fn();
    s.handle().leadTo(FRONT, first);
    s.run(400);
    s.handle().leadTo(OTHER, second);
    s.run(LONG);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(s.section.dataset.guidingStarLandings).toBe("1");
  });

  it("CG4 a cancel removes the star and its trail at once and nothing arrives; a cancel while idle does nothing", () => {
    const s = mount();
    const onArrive = vi.fn();
    s.handle().leadTo(FRONT, onArrive);
    s.run(400);
    expect(mesh().mesh.visible).toBe(true);
    s.handle().cancel();
    expect(mesh().mesh.visible).toBe(false);
    expect(s.section.dataset.guidingStar).toBe("idle");
    expect(s.tick()).toBe(false);
    r3f.invalidate.mockClear();
    s.handle().cancel();
    expect(r3f.invalidate).not.toHaveBeenCalled();
    s.handle().leadTo(OTHER);
    s.run(LONG);
    expect(onArrive).not.toHaveBeenCalled();
    expect(s.section.dataset.guidingStarLandings).toBe("1");
  });

  it("CG5 outside WORLD_EXPLORE: a running star goes and leadTo does nothing", () => {
    const s = mount();
    const onArrive = vi.fn();
    s.handle().leadTo(FRONT, onArrive);
    s.run(200);
    s.view.rerender(<ChristmasGuidingStar {...s.props} enabled={false} />);
    expect([mesh().mesh.visible, s.section.dataset.guidingStar]).toEqual([false, "idle"]);
    s.handle().leadTo(FRONT, onArrive);
    expect(s.tick()).toBe(false);
    expect(onArrive).not.toHaveBeenCalled();
  });

  it("CG6 (F) reduced motion: no star and no trail; it arrives on the next frame, and can still be cancelled before", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const s = mount();
    const onArrive = vi.fn();
    s.handle().leadTo(FRONT, onArrive);
    s.handle().cancel();
    expect(s.tick()).toBe(false);
    expect(onArrive).not.toHaveBeenCalled();
    s.handle().leadTo(FRONT, onArrive);
    expect(onArrive).not.toHaveBeenCalled();
    expect(s.tick()).toBe(false);
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect([mesh().mesh.visible, s.section.dataset.guidingStarLandings]).toEqual([false, undefined]);
  });

  it("CG7 the tree grows on the way: the star does not jump in the world and lands on the ornament's new place", () => {
    const next = BAND + 1;
    const delta = treeGrowthRise(M, BAND, next);
    for (const followsNewest of [true, false]) {
      const s = mount();
      const worldY = (n: number) => mesh().centre.getY(mesh().mesh.geometry.instanceCount - 1) + treeTopY(M, n) + s.rise.offset;
      if (!followsNewest) s.rig.depth = bandFocusDepth(M, BAND, 1);
      s.handle().leadTo(FRONT);
      s.run(300);
      const before = worldY(BAND);
      if (followsNewest) applyTreeGrowthToRig(s.rig, M, BAND, next); // held in world space
      startTreeRise(s.rise, delta, !followsNewest, false);
      s.view.rerender(<ChristmasGuidingStar {...s.props} bandCount={next} />);
      s.tick();
      expect(Math.abs(worldY(next) - before)).toBeLessThan(0.25);
      s.rise.offset = 0;
      if (followsNewest) s.rig.depth = bandFocusDepth(M, next, BAND);
      else s.rig.depth = bandFocusDepth(M, next, BAND);
      s.run(LONG, () => !s.handle().isLeading());
      const p = treeCoordToWorld(CHRISTMAS_TREE, FRONT, next);
      expect(worldY(next)).toBeCloseTo(p.y - PATH.landDrop, 4);
      cleanup();
    }
  });

  it("CG8 a tier change keeps the star flying on new buffers; the unmount disposes and nothing arrives", () => {
    const s = mount();
    const onArrive = vi.fn();
    s.handle().leadTo(FRONT, onArrive);
    s.run(300);
    const old = vi.fn();
    mesh().mesh.geometry.addEventListener("dispose", old);
    useDeviceStore.setState({ qualityTier: "LOW" });
    s.view.rerender(<ChristmasGuidingStar {...s.props} />);
    expect(old).toHaveBeenCalledTimes(1);
    expect(created.meshes).toHaveLength(2);
    expect(s.tick()).toBe(true);
    expect(mesh().mesh.visible).toBe(true);
    const last = vi.fn();
    mesh().mesh.geometry.addEventListener("dispose", last);
    s.view.unmount();
    expect(last).toHaveBeenCalledTimes(1);
    expect([s.props.handleRef.current, s.props.tickRef.current, s.section.dataset.guidingStar]).toEqual([null, null, "idle"]);
    expect(onArrive).not.toHaveBeenCalled();
  });
});
