import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EFFECT_POOL_CAPS } from "@/config/performance.config";
import { DRAG_START_DISTANCE_PX } from "@/config/interaction.config";
import { ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import { createNudgeFrame, createObjectPoolManager, nudgeDurationMs, releaseExpiredNudges, startNudge } from "@/core/effects";
import { CHRISTMAS_PINE_FOLIAGE } from "@/components/models/christmas/christmasVillageTaps";
import { CHRISTMAS_PINE_PARTS } from "@/config/events/christmas.village.config";
import { createFoliageSwayScratch } from "../foliageSway";
import { christmasOrnamentBatchName, ORNAMENT_IDS_USERDATA_KEY } from "./christmasOrnamentBatches";
import {
  createPlazaTapHandlers,
  recordGimmickOn,
  villageProxyDefers,
  writePineShake,
  type PineShakeState,
  type PineShakeTarget,
} from "./plazaTaps";

afterEach(() => vi.restoreAllMocks());

const named = (name: string): Object3D => {
  const o = new Object3D();
  o.name = name;
  return o;
};

describe("plaza tap handlers (MFW-114)", () => {
  it("PT1 the tree body stops a tap (and nothing else); a drag passes through", () => {
    const onTapped = vi.fn();
    const h = createPlazaTapHandlers(onTapped);
    const stop = vi.fn();
    h.onTreeBodyClick({ delta: 0, stopPropagation: stop });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onTapped).not.toHaveBeenCalled();
    const stop2 = vi.fn();
    h.onTreeBodyClick({ delta: DRAG_START_DISTANCE_PX + 1, stopPropagation: stop2 });
    expect(stop2).not.toHaveBeenCalled();
    expect(onTapped).not.toHaveBeenCalled();
  });

  it("PT2 an empty-ground tap launches from the sky at the point in scene space; a proxy on the ray or a drag does nothing", () => {
    const onTapped = vi.fn();
    const h = createPlazaTapHandlers(onTapped);
    const scene = new Scene();
    const ground = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    scene.add(ground);
    const point = new Vector3(1, 0, 2);
    const stop = vi.fn();
    h.onGroundClick({ delta: 0, point, object: ground, intersections: [{ object: ground }], stopPropagation: stop });
    expect(onTapped).toHaveBeenCalledTimes(1);
    expect(onTapped).toHaveBeenCalledWith("sky", 0, { x: 1, z: 2 });
    expect(stop).toHaveBeenCalledTimes(1);

    onTapped.mockClear();
    const stopProxy = vi.fn();
    h.onGroundClick({
      delta: 0,
      point,
      object: ground,
      intersections: [{ object: named("scene-prop-tap-house-0") }, { object: ground }],
      stopPropagation: stopProxy,
    });
    expect(onTapped).not.toHaveBeenCalled();
    expect(stopProxy).not.toHaveBeenCalled();

    const stopDrag = vi.fn();
    h.onGroundClick({ delta: DRAG_START_DISTANCE_PX + 1, point, object: ground, intersections: [], stopPropagation: stopDrag });
    expect(onTapped).not.toHaveBeenCalled();
    expect(stopDrag).not.toHaveBeenCalled();
  });

  it("PT3 a proxy defers only to an ornament batch further along the ray", () => {
    const ornament = named(christmasOrnamentBatchName(ORNAMENT_DESIGN_IDS[2]));
    const proxy = named("scene-prop-tap-house-0");
    expect(villageProxyDefers({ distance: 5, intersections: [{ object: proxy, distance: 5 }, { object: ornament, distance: 7 }] })).toBe(true);
    expect(villageProxyDefers({ distance: 5, intersections: [{ object: ornament, distance: 3 }, { object: proxy, distance: 5 }] })).toBe(false);
    expect(villageProxyDefers({ distance: 5, intersections: [{ object: proxy, distance: 5 }, { object: named("christmas-snow-ground"), distance: 9 }] })).toBe(false);
    expect(villageProxyDefers({ distance: 5, intersections: "nope" })).toBe(false);
    for (const d of ORNAMENT_DESIGN_IDS) {
      expect(villageProxyDefers({ distance: 1, intersections: [{ object: named(christmasOrnamentBatchName(d)), distance: 2 }] })).toBe(true);
    }
  });

  it("PT4 recordGimmickOn writes the last gimmick and counts up; a null element is a no-op", () => {
    const el = document.createElement("section");
    recordGimmickOn(el, "house-lights");
    expect(el.getAttribute("data-last-gimmick")).toBe("house-lights");
    expect(el.getAttribute("data-gimmick-count")).toBe("1");
    recordGimmickOn(el, "house-lights");
    expect(el.getAttribute("data-last-gimmick")).toBe("house-lights");
    expect(el.getAttribute("data-gimmick-count")).toBe("2");
    expect(() => recordGimmickOn(null, "firework")).not.toThrow();
  });
});

describe("tree body tap: the light wave (MFW-169)", () => {
  const TOWARDS = { x: 0, y: 0, z: -1 }; // the ray direction: the camera looks along -Z
  /** One ornament whose outward normal is +Z (facing the camera) or -Z (the far side of the tree). */
  const ornament = (facing: 1 | -1) => {
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
    mesh.name = christmasOrnamentBatchName(ORNAMENT_DESIGN_IDS[0]);
    mesh.userData[ORNAMENT_IDS_USERDATA_KEY] = ["some-id"];
    mesh.instanceMatrix.array[10] = facing;
    return mesh;
  };
  const tap = (intersections: unknown[], delta = 0) => {
    const onTreeTapped = vi.fn();
    const stopPropagation = vi.fn();
    const h = createPlazaTapHandlers(vi.fn(), onTreeTapped);
    h.onTreeBodyClick({ delta, distance: 5, ray: { direction: TOWARDS }, intersections, stopPropagation });
    return { waves: onTreeTapped.mock.calls.length, stops: stopPropagation.mock.calls.length };
  };

  it("PT6 a tap on the bare body starts one wave; a drag starts none", () => {
    expect(tap([{ object: named("christmas-tree-skirt"), distance: 5 }])).toEqual({ waves: 1, stops: 1 });
    expect(tap([], DRAG_START_DISTANCE_PX + 1)).toEqual({ waves: 0, stops: 0 });
  });

  it("PT7 an ornament facing the camera behind the hit keeps the tap; a far-side one does not", () => {
    expect(tap([{ object: ornament(1), distance: 6, instanceId: 0 }])).toEqual({ waves: 0, stops: 0 });
    expect(tap([{ object: ornament(-1), distance: 9, instanceId: 0 }])).toEqual({ waves: 1, stops: 1 });
    expect(tap([{ object: ornament(1), distance: 4, instanceId: 0 }])).toEqual({ waves: 1, stops: 1 }); // in front: it already declined
  });
});

describe("writePineShake (MFW-114)", () => {
  it("PT5 idle writes nothing; a nudge writes every instance; after the release one rest write, then idle again", () => {
    const pools = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH);
    const instances = CHRISTMAS_PINE_FOLIAGE.clumps;
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), instances.length);
    const spy = vi.spyOn(mesh, "setMatrixAt");
    const target: PineShakeTarget = {
      mesh: { current: mesh },
      instances,
      part: CHRISTMAS_PINE_PARTS.FULL.clump,
      shake: {
        pool: pools.nudge,
        owners: CHRISTMAS_PINE_FOLIAGE.clumpOwners,
        nowMs: 0,
        reducedMotion: false,
        frame: createNudgeFrame(),
        stretchIndex: 0,
      },
    };
    const state: PineShakeState = { wasShaking: false };
    const scratch = createFoliageSwayScratch();
    const T0 = 10_000;

    expect(writePineShake([target], T0, false, state, scratch)).toBe(false);
    expect(spy).not.toHaveBeenCalled();

    startNudge(pools.nudge, "tree", 1, T0, 0);
    expect(writePineShake([target], T0 + 50, false, state, scratch)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(instances.length);
    expect(state.wasShaking).toBe(true);

    spy.mockClear();
    const end = T0 + nudgeDurationMs("tree", false) + 1;
    expect(releaseExpiredNudges(pools.nudge, end, false)).toBe(1);
    expect(writePineShake([target], end, false, state, scratch)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(instances.length); // the rest pose
    expect(state.wasShaking).toBe(false);

    spy.mockClear();
    expect(writePineShake([target], end + 16, false, state, scratch)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("PT5b a target whose mesh is not mounted is skipped", () => {
    const pools = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH);
    startNudge(pools.nudge, "tree", 0, 0, 0);
    const target: PineShakeTarget = {
      mesh: { current: null },
      instances: CHRISTMAS_PINE_FOLIAGE.snowCaps,
      part: CHRISTMAS_PINE_PARTS.FULL.snowCap,
      shake: { pool: pools.nudge, owners: CHRISTMAS_PINE_FOLIAGE.snowCapOwners, nowMs: 0, reducedMotion: false, frame: createNudgeFrame() },
    };
    expect(writePineShake([target], 10, false, { wasShaking: false }, createFoliageSwayScratch())).toBe(false);
  });
});
