import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
  type MeshStandardMaterial,
} from "three";
import {
  NEW_YEAR_BACKGROUND_STAR_MATERIAL,
  NEW_YEAR_CLAY_MATERIAL,
  NEW_YEAR_PALETTE,
  NEW_YEAR_PLAZA,
  NEW_YEAR_PLAZA_MATERIAL,
  NEW_YEAR_PLINTH_MATERIAL,
  NEW_YEAR_RING_PATH_MATERIAL,
  NEW_YEAR_SKY_GRADIENT_MATERIAL,
} from "@/config/events/newYear.look.config";
import { NEW_YEAR_SCULPTURE, NEW_YEAR_SCULPTURE_SIGN, NEW_YEAR_SKY_BACKDROP, sculptureSignPoint } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_ENVIRONMENT_TIERS, type RenderTier } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { segmentDigitLayout, segmentTextWidth } from "@/core/world/segmentDigits";
import { skyBackdropStarPoints, type SkyBackdropLayout } from "@/core/world/skyBackdrop";
import { createMatteMaterial, createPartGeometry } from "../geometry";
import { NEW_YEAR_SCENE_OBJECT_NAMES } from "./newYearSceneNames";

/*
 * MFW-135: the static New Year scene shell — the snow-free plaza (ground + ring path, mirroring christmasTreeMeshes.ts), the clay
 * "2027" (one InstancedMesh of seven-segment bars) on its plinth, standing as a sign at the back of the plaza (MFW-165), and the sky
 * backdrop (a vertex-coloured gradient strip and one background-star InstancedMesh over the streamed zone window). 6 draw calls for
 * any zone count. Every material is the shared lit
 * matte program (the gradient: its design-body vertex-colour variant; the bars and stars: its instanced variant).
 */

export interface NewYearEnvironmentAssets {
  readonly ground: Mesh;
  readonly ringPath: Mesh;
  readonly plinth: Mesh;
  readonly sculpture: InstancedMesh;
  readonly skyGradient: Mesh;
  readonly backgroundStars: InstancedMesh;
  /** ground, ringPath, plinth, segment, skyGradient, star (6). */
  readonly geometries: readonly BufferGeometry[];
  /** plaza, ringPath, plinth, clay, skyGradient, backgroundStar (6). */
  readonly materials: readonly MeshStandardMaterial[];
  /** Background-star instances the mesh holds: the full stream window × the tier's stars per zone. */
  readonly starCapacity: number;
  /**
   * Disposes each geometry, material and both InstancedMeshes (once per call). No latch: three's dispose() is safe to call again,
   * and StrictMode's simulated unmount must not turn the real unmount into a no-op (as ChristmasTreeAssets).
   */
  dispose(): void;
}

/** One ring of quads across the ring path width (technical). */
const RING_PHI_SEGMENTS = 1;
const VECTOR3_ITEM_SIZE = 3;
/** RGBA bytes per vertex: the MFW-65 design-body colour layout (one program variant with the hero / house). */
const COLOR_ITEM_SIZE = 4;
const BYTE_MAX = 255;
/** Gradient strip: 3 rows (horizon, mid, zenith) × left / right. */
const GRADIENT_VERTICES = 6;
// prettier-ignore
const GRADIENT_INDEX = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4];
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

function writeRgba(colors: Uint8Array, vertex: number, hex: string): void {
  SCRATCH_COLOR.set(hex); // sRGB hex → linear working colour (as createStaticMeshGeometry)
  const o = vertex * COLOR_ITEM_SIZE;
  colors[o] = Math.round(SCRATCH_COLOR.r * BYTE_MAX);
  colors[o + 1] = Math.round(SCRATCH_COLOR.g * BYTE_MAX);
  colors[o + 2] = Math.round(SCRATCH_COLOR.b * BYTE_MAX);
  colors[o + 3] = BYTE_MAX;
}

/** The gradient strip with zeroed positions (applyNewYearSkyBackdrop writes them), +Z normals and RGBA rows bottom to top. */
function createSkyGradientGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(GRADIENT_VERTICES * VECTOR3_ITEM_SIZE), VECTOR3_ITEM_SIZE));
  const normals = new Float32Array(GRADIENT_VERTICES * VECTOR3_ITEM_SIZE);
  for (let i = 0; i < GRADIENT_VERTICES; i++) normals[i * VECTOR3_ITEM_SIZE + 2] = 1;
  g.setAttribute("normal", new BufferAttribute(normals, VECTOR3_ITEM_SIZE));
  const colors = new Uint8Array(GRADIENT_VERTICES * COLOR_ITEM_SIZE);
  const rows = [NEW_YEAR_PALETTE.skyHorizon, NEW_YEAR_PALETTE.skyMid, NEW_YEAR_PALETTE.skyZenith];
  rows.forEach((hex, r) => {
    writeRgba(colors, 2 * r, hex);
    writeRgba(colors, 2 * r + 1, hex);
  });
  g.setAttribute("color", new BufferAttribute(colors, COLOR_ITEM_SIZE, true));
  g.setIndex(GRADIENT_INDEX);
  return g;
}

export function createNewYearEnvironmentAssets(tier: RenderTier): NewYearEnvironmentAssets {
  const detail = NEW_YEAR_ENVIRONMENT_TIERS[tier];
  const plaza = NEW_YEAR_PLAZA;
  const s = NEW_YEAR_SCULPTURE;

  const plazaMaterial = createMatteMaterial(NEW_YEAR_PLAZA_MATERIAL);
  const ringPathMaterial = createMatteMaterial(NEW_YEAR_RING_PATH_MATERIAL);
  const plinthMaterial = createMatteMaterial(NEW_YEAR_PLINTH_MATERIAL);
  const clayMaterial = createMatteMaterial(NEW_YEAR_CLAY_MATERIAL);
  const skyGradientMaterial = createMatteMaterial(NEW_YEAR_SKY_GRADIENT_MATERIAL);
  const backgroundStarMaterial = createMatteMaterial(NEW_YEAR_BACKGROUND_STAR_MATERIAL);

  const groundGeometry = new CircleGeometry(plaza.groundRadius, plaza.groundSegments).rotateX(-Math.PI / 2);
  const ringPathGeometry = new RingGeometry(
    plaza.radius - plaza.ringPath.width,
    plaza.radius,
    plaza.ringPath.segments,
    RING_PHI_SEGMENTS,
  ).rotateX(-Math.PI / 2);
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
  const skyGradientGeometry = createSkyGradientGeometry();
  const starGeometry = new OctahedronGeometry(NEW_YEAR_SKY_BACKDROP.starRadius, 0);

  const ground = new Mesh(groundGeometry, plazaMaterial);
  ground.name = NEW_YEAR_SCENE_OBJECT_NAMES.ground;
  ground.position.y = plaza.groundY;
  const ringPath = new Mesh(ringPathGeometry, ringPathMaterial);
  ringPath.name = NEW_YEAR_SCENE_OBJECT_NAMES.ringPath;
  ringPath.position.y = plaza.groundY + plaza.ringPath.liftY;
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

  const starCapacity = STREAM_WINDOW_ZONES * detail.backgroundStarsPerZone;
  const backgroundStars = new InstancedMesh(starGeometry, backgroundStarMaterial, starCapacity);
  backgroundStars.name = NEW_YEAR_SCENE_OBJECT_NAMES.backgroundStars;
  backgroundStars.count = 0;

  const geometries = Object.freeze([groundGeometry, ringPathGeometry, plinthGeometry, segmentGeometry, skyGradientGeometry, starGeometry]);
  const materials = Object.freeze([plazaMaterial, ringPathMaterial, plinthMaterial, clayMaterial, skyGradientMaterial, backgroundStarMaterial]);
  return {
    ground,
    ringPath,
    plinth,
    sculpture,
    skyGradient,
    backgroundStars,
    geometries,
    materials,
    starCapacity,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      sculpture.dispose();
      backgroundStars.dispose();
    },
  };
}

/**
 * Writes the gradient corners and the background-star translations for a sky window, in place (the star centres come from the pure
 * skyBackdropStarPoints, which allocates its result: call on a layout or tier change only, never per frame). Throws RangeError when
 * the window holds more stars than the mesh capacity.
 */
export function applyNewYearSkyBackdrop(assets: NewYearEnvironmentAssets, layout: SkyBackdropLayout, tier: RenderTier): void {
  const perZone = NEW_YEAR_ENVIRONMENT_TIERS[tier].backgroundStarsPerZone;
  const points = skyBackdropStarPoints(NEW_YEAR_SKY, layout, NEW_YEAR_SKY_BACKDROP.starSeed, perZone);
  const count = points.length / VECTOR3_ITEM_SIZE;
  if (count > assets.starCapacity) throw new RangeError(`${count} background stars exceed the capacity ${assets.starCapacity}`);

  const g = assets.skyGradient.geometry;
  const position = g.getAttribute("position") as BufferAttribute;
  const ys = [layout.bottomY, layout.bottomY + NEW_YEAR_SKY_BACKDROP.gradientMidHeight, layout.topY];
  for (let r = 0; r < ys.length; r++) {
    position.setXYZ(2 * r, layout.left, ys[r], layout.gradientZ);
    position.setXYZ(2 * r + 1, layout.right, ys[r], layout.gradientZ);
  }
  position.needsUpdate = true;
  g.computeBoundingSphere();

  const stars = assets.backgroundStars;
  for (let i = 0; i < count; i++) {
    const k = i * VECTOR3_ITEM_SIZE;
    stars.setMatrixAt(i, SCRATCH_MATRIX.makeTranslation(points[k], points[k + 1], points[k + 2]));
  }
  stars.count = count;
  stars.instanceMatrix.needsUpdate = true;
  stars.computeBoundingSphere();
}

/** Shadow flags of the tier: the plinth and the "2027" cast; the ground and the ring path receive. Set on the objects (R3F does not own primitives). */
export function applyNewYearEnvironmentShadows(assets: NewYearEnvironmentAssets, shadows: boolean): void {
  assets.plinth.castShadow = shadows;
  assets.sculpture.castShadow = shadows;
  assets.ground.receiveShadow = shadows;
  assets.ringPath.receiveShadow = shadows;
}

/** Main-pass draw calls of the environment: ground, ring path, plinth, sculpture, gradient, stars — for any zone count. */
export function newYearEnvironmentDrawCalls(): number {
  return 6;
}
