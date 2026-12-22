import {
  BufferAttribute,
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  NEW_YEAR_BACKGROUND_STAR_MATERIAL,
  NEW_YEAR_CLAY_MATERIAL,
  NEW_YEAR_GROUND_MATERIAL,
  NEW_YEAR_PALETTE,
  NEW_YEAR_PLAZA,
  NEW_YEAR_PLINTH_MATERIAL,
} from "@/config/events/newYear.look.config";
import { NEW_YEAR_LAMP_POOL, NEW_YEAR_NIGHT_SKY, NEW_YEAR_NIGHT_SKY_GRID, NEW_YEAR_SMALL_STARS } from "@/config/events/newYear.night.config";
import { NEW_YEAR_SCULPTURE, NEW_YEAR_SCULPTURE_SIGN, NEW_YEAR_SKY_BACKDROP, sculptureSignPoint } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_ENVIRONMENT_TIERS, type RenderTier } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { buildNightSkyMesh } from "@/core/world/nightSky";
import { segmentDigitLayout, segmentTextWidth } from "@/core/world/segmentDigits";
import { SKY_STAR_ITEM_SIZE, skyBackdropStars, type SkyBackdropLayout } from "@/core/world/skyBackdrop";
import {
  createBlobShadowGeometry,
  createBlobShadowInstances,
  createFanMaterial,
  createVertexAlphaGeometry,
  NO_RAYCAST,
  writeStaticBlobShadows,
} from "../blobShadowMeshes";
import { createMatteMaterial, createPartGeometry } from "../geometry";
import { NEW_YEAR_SCENE_OBJECT_NAMES } from "./newYearSceneNames";
import { NEW_YEAR_VILLAGE_LAYOUT } from "./newYearVillageLayout";

/*
 * MFW-135: the static New Year scene shell — the snow-free plaza, the clay "2027" (one InstancedMesh of seven-segment bars) on its
 * plinth, standing as a sign at the back of the plaza (MFW-165), and the sky backdrop. MFW-172 (night scene): the ring path is part of
 * the ground mesh, the sky mesh also carries the horizon glow and two layers of hills, and one InstancedMesh draws the light pools
 * under the lamps. 6 draw calls for any zone count.
 */

export interface NewYearEnvironmentAssets {
  readonly ground: Mesh;
  readonly plinth: Mesh;
  readonly sculpture: InstancedMesh;
  readonly skyGradient: Mesh;
  readonly backgroundStars: InstancedMesh;
  /** MFW-172: the warm light on the ground, one instance per lamp plus one for the lit sign. Turns with the plaza. */
  readonly lampPools: InstancedMesh;
  /** ground, plinth, segment, skyGradient, star, lampPool (6). */
  readonly geometries: readonly BufferGeometry[];
  /** ground, plinth, clay, skyGradient, backgroundStar, lampPool (6). */
  readonly materials: readonly Material[];
  /** Background-star instances the mesh holds: the full stream window × the tier's stars per zone. */
  readonly starCapacity: number;
  /**
   * Disposes each geometry, material and the InstancedMeshes (once per call). No latch: three's dispose() is safe to call again,
   * and StrictMode's simulated unmount must not turn the real unmount into a no-op (as ChristmasTreeAssets).
   */
  dispose(): void;
}

/** RGBA per vertex: the MFW-65 design-body colour layout (one program variant with the hero / house). */
const COLOR_ITEM_SIZE = 4;
const BYTE_MAX = 255;
/** A background star is one triangle of 1-2 px: the rim of a 3-segment circle (vertex 0 is its centre). */
const STAR_SEGMENTS = 3;
const STAR_INDEX = [1, 2, 3];
/** Bars standing upright are lying bars turned a quarter turn about Z. */
const UPRIGHT_ROTATION_RAD = Math.PI / 2;
/** Zones in the full stream window (2 × radius + 1). */
const STREAM_WINDOW_ZONES = 2 * ZONE_STREAM_LOAD_RADIUS + 1;

/** Module-level scratch: writing matrices allocates nothing. */
const SCRATCH_MATRIX = new Matrix4();
const SCRATCH_POSITION = new Vector3();
const SCRATCH_QUATERNION = new Quaternion();
const SCRATCH_SCALE = new Vector3(1, 1, 1);
const Z_AXIS = new Vector3(0, 0, 1);
const SCRATCH_COLOR = new Color();

/**
 * The plaza as one disc: the ground, the ring path and the ground outside it, with a hard colour edge on both sides of the path.
 * Triangles = groundSegments x 5.
 */
function createGroundGeometry(segments: number): BufferGeometry {
  const plaza = NEW_YEAR_PLAZA;
  const inner = plaza.radius - plaza.ringPath.width;
  const parts = [
    { geometry: new CircleGeometry(inner, segments), color: NEW_YEAR_PALETTE.plazaStone },
    { geometry: new RingGeometry(inner, plaza.radius, segments, 1), color: NEW_YEAR_PALETTE.ringPath },
    { geometry: new RingGeometry(plaza.radius, plaza.drawnRadius, segments, 1), color: NEW_YEAR_PALETTE.plazaStone },
  ];
  for (const { geometry, color } of parts) {
    SCRATCH_COLOR.set(color); // sRGB hex -> linear working colour (as createStaticMeshGeometry)
    const rgba = [SCRATCH_COLOR.r, SCRATCH_COLOR.g, SCRATCH_COLOR.b, 1].map((c) => Math.round(c * BYTE_MAX));
    const colors = new Uint8Array(geometry.getAttribute("position").count * COLOR_ITEM_SIZE);
    for (let i = 0; i < colors.length; i++) colors[i] = rgba[i % COLOR_ITEM_SIZE];
    geometry.setAttribute("color", new BufferAttribute(colors, COLOR_ITEM_SIZE, true));
    geometry.deleteAttribute("uv");
  }
  const merged = mergeGeometries(parts.map((p) => p.geometry));
  for (const p of parts) p.geometry.dispose();
  return merged.rotateX(-Math.PI / 2);
}

/** The night sky, its horizon glow and the hills (nightSky.ts), over the whole backdrop width. */
function createNightSkyGeometry(tier: RenderTier): BufferGeometry {
  const detail = NEW_YEAR_ENVIRONMENT_TIERS[tier];
  const backdrop = NEW_YEAR_SKY_BACKDROP;
  const data = buildNightSkyMesh(NEW_YEAR_NIGHT_SKY, {
    left: NEW_YEAR_SKY.centerX - backdrop.width / 2,
    right: NEW_YEAR_SKY.centerX + backdrop.width / 2,
    centerX: NEW_YEAR_SKY.centerX,
    groundY: backdrop.groundY,
    skyZ: NEW_YEAR_SKY.planeZ - backdrop.gradientDepthOffset,
    planeZ: NEW_YEAR_SKY.planeZ,
    glowRows: NEW_YEAR_NIGHT_SKY_GRID.glow,
    upperRows: NEW_YEAR_NIGHT_SKY_GRID.above,
    columnBias: NEW_YEAR_NIGHT_SKY_GRID.columnBias,
    skyColumns: detail.skyColumns,
    hillColumns: detail.hillColumns,
  });
  const g = createVertexAlphaGeometry(data);
  g.userData.topVertices = data.topVertices;
  return g;
}

/** Fills the light pools: one per village lamp, then the wider one in front of the sign (writeSignPool draws it while the sign is lit). */
function createLampPools(tier: RenderTier): InstancedMesh {
  const look = NEW_YEAR_LAMP_POOL;
  const detail = NEW_YEAR_ENVIRONMENT_TIERS[tier];
  const lamps = NEW_YEAR_VILLAGE_LAYOUT.lamps;
  const geometry = createBlobShadowGeometry({ segments: detail.poolSegments, rings: detail.poolRings, falloffExponent: look.falloffExponent });
  const material = createFanMaterial({ color: look.color, opacity: look.opacity, additive: false });
  const pools = createBlobShadowInstances(geometry, material, lamps.length + 1, NEW_YEAR_SCENE_OBJECT_NAMES.lampPools);
  writeStaticBlobShadows(pools, [{ transforms: lamps, radii: { radiusX: look.radius, radiusZ: look.radius } }], look.liftY);
  return pools;
}

export function createNewYearEnvironmentAssets(tier: RenderTier): NewYearEnvironmentAssets {
  const detail = NEW_YEAR_ENVIRONMENT_TIERS[tier];
  const plaza = NEW_YEAR_PLAZA;
  const s = NEW_YEAR_SCULPTURE;

  const plazaMaterial = createMatteMaterial(NEW_YEAR_GROUND_MATERIAL);
  const plinthMaterial = createMatteMaterial(NEW_YEAR_PLINTH_MATERIAL);
  const clayMaterial = createMatteMaterial(NEW_YEAR_CLAY_MATERIAL);
  // Unlit and not tone-mapped: the config holds the drawn colours, and a pixel of sky costs one interpolated colour.
  const skyGradientMaterial = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const backgroundStarMaterial = createMatteMaterial(NEW_YEAR_BACKGROUND_STAR_MATERIAL);

  const groundGeometry = createGroundGeometry(detail.groundSegments);
  const plinthGeometry = createPartGeometry({
    kind: "roundedBox",
    width: segmentTextWidth(s.text, s) + 2 * s.plinth.margin,
    height: s.plinth.height,
    depth: s.plinth.depth,
    radius: s.plinth.cornerRadius,
    segments: detail.roundedSegments,
  });
  const segmentGeometry = createPartGeometry({
    kind: "roundedBox",
    width: s.segmentLength,
    height: s.thickness,
    depth: s.depth,
    radius: s.cornerRadius,
    segments: detail.roundedSegments,
  });
  const skyGradientGeometry = createNightSkyGeometry(tier);
  const starGeometry = new CircleGeometry(NEW_YEAR_SKY_BACKDROP.starRadius, STAR_SEGMENTS, Math.PI / 2);
  starGeometry.setIndex(STAR_INDEX);
  starGeometry.userData.restPositions = Float32Array.from(starGeometry.getAttribute("position").array);
  starGeometry.userData.scale = 1;

  const ground = new Mesh(groundGeometry, plazaMaterial);
  ground.name = NEW_YEAR_SCENE_OBJECT_NAMES.ground;
  ground.position.y = plaza.groundY;
  // MFW-165: the plaza layout scaled about the plinth's bottom centre into the sign spot (sculptureSignPoint).
  const plinth = new Mesh(plinthGeometry, plinthMaterial);
  plinth.name = NEW_YEAR_SCENE_OBJECT_NAMES.plinth;
  const plinthCentre = sculptureSignPoint({ x: 0, y: plaza.groundY + s.plinth.height / 2, z: 0 });
  plinth.position.set(plinthCentre.x, plinthCentre.y, plinthCentre.z);
  plinth.scale.setScalar(NEW_YEAR_SCULPTURE_SIGN.scale);

  const bars = segmentDigitLayout(s.text, s);
  const sculpture = new InstancedMesh(segmentGeometry, clayMaterial, bars.length);
  sculpture.name = NEW_YEAR_SCENE_OBJECT_NAMES.sculpture;
  const baseY = plaza.groundY + s.plinth.height;
  bars.forEach((bar, i) => {
    SCRATCH_POSITION.set(bar.x, baseY + bar.y, 0);
    SCRATCH_QUATERNION.setFromAxisAngle(Z_AXIS, bar.vertical ? UPRIGHT_ROTATION_RAD : 0);
    sculpture.setMatrixAt(i, SCRATCH_MATRIX.compose(SCRATCH_POSITION, SCRATCH_QUATERNION, SCRATCH_SCALE));
  });
  sculpture.instanceMatrix.needsUpdate = true;
  // MFW-165: the bars keep the plaza layout; the mesh transform stands the whole "2027" in the sign spot (sculptureSignPoint).
  const origin = sculptureSignPoint({ x: 0, y: 0, z: 0 });
  sculpture.position.set(origin.x, origin.y, origin.z);
  sculpture.scale.setScalar(NEW_YEAR_SCULPTURE_SIGN.scale);
  sculpture.computeBoundingSphere();

  const skyGradient = new Mesh(skyGradientGeometry, skyGradientMaterial);
  skyGradient.name = NEW_YEAR_SCENE_OBJECT_NAMES.skyGradient;
  skyGradient.raycast = NO_RAYCAST;

  const starCapacity = STREAM_WINDOW_ZONES * detail.backgroundStarsPerZone;
  const backgroundStars = new InstancedMesh(starGeometry, backgroundStarMaterial, starCapacity);
  backgroundStars.name = NEW_YEAR_SCENE_OBJECT_NAMES.backgroundStars;
  backgroundStars.count = 0;
  backgroundStars.raycast = NO_RAYCAST;

  const lampPools = createLampPools(tier);

  const geometries = Object.freeze([groundGeometry, plinthGeometry, segmentGeometry, skyGradientGeometry, starGeometry, lampPools.geometry]);
  const materials = Object.freeze([
    plazaMaterial,
    plinthMaterial,
    clayMaterial,
    skyGradientMaterial,
    backgroundStarMaterial,
    lampPools.material as Material,
  ]);
  return {
    ground,
    plinth,
    sculpture,
    skyGradient,
    backgroundStars,
    lampPools,
    geometries,
    materials,
    starCapacity,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      sculpture.dispose();
      backgroundStars.dispose();
      lampPools.dispose();
    },
  };
}

/**
 * Moves the top of the sky and writes the background stars for a sky window, in place (skyBackdropStars allocates its result: call on
 * a layout or tier change only, never per frame). The horizon, its glow and the hills never move. Throws RangeError when the window
 * holds more stars than the mesh capacity.
 */
export function applyNewYearSkyBackdrop(assets: NewYearEnvironmentAssets, layout: SkyBackdropLayout, tier: RenderTier): void {
  const perZone = NEW_YEAR_ENVIRONMENT_TIERS[tier].backgroundStarsPerZone;
  const data = skyBackdropStars(NEW_YEAR_SKY, layout, NEW_YEAR_SMALL_STARS[tier], perZone, STREAM_WINDOW_ZONES);
  const count = data.length / SKY_STAR_ITEM_SIZE;
  if (count > assets.starCapacity) throw new RangeError(`${count} background stars exceed the capacity ${assets.starCapacity}`);

  const g = assets.skyGradient.geometry;
  const position = g.getAttribute("position") as BufferAttribute;
  for (const v of g.userData.topVertices as readonly number[]) position.setY(v, layout.topY);
  position.needsUpdate = true;
  g.computeBoundingSphere();

  const stars = assets.backgroundStars;
  for (let i = 0; i < count; i++) {
    const k = i * SKY_STAR_ITEM_SIZE;
    const scale = data[k + 3];
    stars.setMatrixAt(i, SCRATCH_MATRIX.makeScale(scale, scale, scale).setPosition(data[k], data[k + 1], data[k + 2]));
  }
  stars.count = count;
  stars.instanceMatrix.needsUpdate = true;
  stars.computeBoundingSphere();
}

/**
 * MFW-178: the size of every small background star as a factor of its own (the shared shape is rewritten, a few vertices). The Find My zoom
 * passes 1 / zoom, so they stay the same small points on screen and do not grow into triangles. No-op when unchanged; no allocation.
 */
export function scaleNewYearBackgroundStars(stars: InstancedMesh, scale: number): void {
  const { geometry } = stars;
  if (geometry.userData.scale === scale) return;
  geometry.userData.scale = scale;
  const rest = geometry.userData.restPositions as Float32Array;
  const position = geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < rest.length; i++) position.array[i] = rest[i] * scale;
  position.needsUpdate = true;
}

/** Shadow flags of the tier: the plinth and the "2027" cast; the ground receives. Set on the objects (R3F does not own primitives). */
export function applyNewYearEnvironmentShadows(assets: NewYearEnvironmentAssets, shadows: boolean): void {
  assets.plinth.castShadow = shadows;
  assets.sculpture.castShadow = shadows;
  assets.ground.receiveShadow = shadows;
}

/** Main-pass draw calls of the environment: ground, plinth, sculpture, sky, stars, lamp pools — for any zone count. */
export function newYearEnvironmentDrawCalls(): number {
  return 6;
}
