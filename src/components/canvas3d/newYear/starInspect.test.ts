import { BoxGeometry, InstancedMesh, MeshBasicMaterial, OrthographicCamera, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WISH_BUBBLE_LIFT_WORLD } from "@/config/inspect.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { collectSkyStars } from "@/core/world/skyStars";
import type { PublicCreation } from "@/services/api/creationTypes";
import type { NewYearStarBatches } from "./newYearStarBatches";
import {
  createStarBubbleScratch,
  createStarTapHandler,
  createStarTapPlaneAssets,
  locateStarInstance,
  writeStarBubble,
  type StarInstanceRef,
} from "./starInspect";

const SIZE = { left: 0, top: 0, width: 390, height: 844 };
const ZOOM = 40;
const LIFT = WISH_BUBBLE_LIFT_WORLD;

function makeBatches(): Pick<NewYearStarBatches, "meshes" | "creationIds"> {
  const meshes = {} as Record<StarDesignId, InstancedMesh>;
  const creationIds = {} as Record<StarDesignId, string[]>;
  STAR_DESIGN_IDS.forEach((d, k) => {
    const m = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
    m.count = 3;
    for (let i = 0; i < 3; i++) {
      const o = i * 16;
      const a = m.instanceMatrix.array as Float32Array;
      a.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1 + i * 0.5 + k * 0.1, 2 * k + i, 0, 1], o);
    }
    meshes[d] = m;
    creationIds[d] = [`${d}-0`, `${d}-1`, `${d}-2`];
  });
  return { meshes: Object.freeze(meshes), creationIds: Object.freeze(creationIds) } as Pick<NewYearStarBatches, "meshes" | "creationIds">;
}

function camera(y = 0): OrthographicCamera {
  const c = new OrthographicCamera(-SIZE.width / 2, SIZE.width / 2, SIZE.height / 2, -SIZE.height / 2, 0.1, 500);
  c.zoom = ZOOM;
  c.position.set(0, y, 10);
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}
function expectedPx(b: Pick<NewYearStarBatches, "meshes">, d: StarDesignId, index: number, cam: OrthographicCamera) {
  const a = b.meshes[d].instanceMatrix.array;
  const o = index * 16;
  const p = new Vector3(a[o + 12], a[o + 13] + LIFT, a[o + 14]).project(cam);
  return { x: ((p.x + 1) / 2) * SIZE.width, y: ((1 - p.y) / 2) * SIZE.height };
}
function parse(el: HTMLElement) {
  const m = /^translate3d\(([-\d.e]+)px, ([-\d.e]+)px, 0(px)?\)$/.exec(el.style.transform);
  expect(m, el.style.transform).not.toBeNull();
  return { x: Number(m![1]), y: Number(m![2]) };
}

let b: Pick<NewYearStarBatches, "meshes" | "creationIds">;
let el: HTMLDivElement;
beforeEach(() => {
  b = makeBatches();
  el = document.createElement("div");
});

describe("star bubble anchor (MFW-145)", () => {
  it("SB1 locateStarInstance finds design 2 index 2; an unknown id gives {null, -1}", () => {
    const out: StarInstanceRef = { design: null, index: -1 };
    expect(locateStarInstance(b.creationIds, `${STAR_DESIGN_IDS[2]}-2`, out)).toBe(true);
    expect(out).toEqual({ design: STAR_DESIGN_IDS[2], index: 2 });
    expect(locateStarInstance(b.creationIds, "nope", out)).toBe(false);
    expect(out).toEqual({ design: null, index: -1 });
  });

  it("SB2 first call moves (true), same call again does not, a camera move does", () => {
    const sc = createStarBubbleScratch();
    const id = `${STAR_DESIGN_IDS[1]}-1`;
    const cam = camera();
    expect(writeStarBubble(sc, b, id, el, cam, SIZE)).toBe(true);
    const want = expectedPx(b, STAR_DESIGN_IDS[1], 1, cam);
    const got = parse(el);
    expect(got.x).toBeCloseTo(want.x, 4);
    expect(got.y).toBeCloseTo(want.y, 4);
    expect(el.style.visibility).toBe("visible");
    expect(writeStarBubble(sc, b, id, el, cam, SIZE)).toBe(false);
    expect(writeStarBubble(sc, b, id, el, camera(0.5), SIZE)).toBe(true);
  });

  it("SB3 an undrawn star hides the bubble", () => {
    const sc = createStarBubbleScratch();
    const id = `${STAR_DESIGN_IDS[1]}-1`;
    expect(writeStarBubble(sc, b, id, el, camera(), SIZE)).toBe(true);
    b.meshes[STAR_DESIGN_IDS[1]].count = 0;
    b.creationIds[STAR_DESIGN_IDS[1]].length = 0;
    expect(writeStarBubble(sc, b, id, el, camera(), SIZE)).toBe(false);
    expect(el.style.visibility).toBe("hidden");
    expect(sc.hasLast).toBe(false);
  });

  it("SB4 an off-screen star hides the bubble", () => {
    const sc = createStarBubbleScratch();
    (b.meshes[STAR_DESIGN_IDS[2]].instanceMatrix.array as Float32Array)[13] = 20; // 800 px above the camera
    expect(writeStarBubble(sc, b, `${STAR_DESIGN_IDS[2]}-0`, el, camera(), SIZE)).toBe(false);
    expect(el.style.visibility).toBe("hidden");
  });

  it("SB5 after the ids are rewritten in place the next call follows the new index", () => {
    const sc = createStarBubbleScratch();
    const d = STAR_DESIGN_IDS[0];
    const id = `${d}-1`;
    const cam = camera();
    writeStarBubble(sc, b, id, el, cam, SIZE);
    const ids = b.creationIds[d];
    ids[1] = "other";
    ids[2] = id;
    expect(writeStarBubble(sc, b, id, el, cam, SIZE)).toBe(true);
    const want = expectedPx(b, d, 2, cam);
    expect(parse(el).y).toBeCloseTo(want.y, 4);
    expect(sc.at.index).toBe(2);
  });

  it("SB6 a new element with the same camera writes again", () => {
    const sc = createStarBubbleScratch();
    const id = `${STAR_DESIGN_IDS[0]}-0`;
    const cam = camera();
    expect(writeStarBubble(sc, b, id, el, cam, SIZE)).toBe(true);
    const el2 = document.createElement("div");
    expect(writeStarBubble(sc, b, id, el2, cam, SIZE)).toBe(true);
    expect(el2.style.visibility).toBe("visible");
  });
});

describe("star tap handler (MFW-145)", () => {
  const SLOTS = skySlots(NEW_YEAR_SKY);
  const item: PublicCreation = {
    id: "s0",
    eventId: "new_year",
    zoneId: 6,
    appearance: { design: "star_sparkle_01" },
    coord: { ...SLOTS[20] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
  const plan = collectSkyStars(NEW_YEAR_SKY, [6], { 6: [item] });
  const w = skyCoordToWorld(NEW_YEAR_SKY, SLOTS[20], 6, 6);

  it("ST1 a drag does nothing; a hit stops propagation once and reports the id; a miss neither", () => {
    const onTapped = vi.fn();
    const handler = createStarTapHandler(NEW_YEAR_SKY, 6, plan, 0.3125, onTapped);
    const stop = vi.fn();
    handler({ delta: 20, point: { x: w.x, y: w.y }, stopPropagation: stop });
    expect(onTapped).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    handler({ delta: 0, point: { x: w.x, y: w.y }, stopPropagation: stop });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onTapped).toHaveBeenCalledWith("s0");
    stop.mockClear();
    onTapped.mockClear();
    handler({ point: { x: w.x + 5, y: w.y }, stopPropagation: stop });
    expect(stop).not.toHaveBeenCalled();
    expect(onTapped).not.toHaveBeenCalled();
  });

  it("SA1 dispose disposes the geometry and the material once each", () => {
    const assets = createStarTapPlaneAssets();
    const g = vi.spyOn(assets.geometry, "dispose");
    const m = vi.spyOn(assets.material, "dispose");
    assets.dispose();
    expect(g).toHaveBeenCalledTimes(1);
    expect(m).toHaveBeenCalledTimes(1);
  });
});
