import {
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  RingGeometry,
  Shape,
  type BufferGeometry,
  type MeshStandardMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CHRISTMAS_PLAZA } from "@/config/events/christmas.look.config";
import { CHRISTMAS_OVERVIEW_BAND_RADIUS } from "@/config/events/christmas.overview.config";
import {
  CHRISTMAS_SNOW_GROUND,
  CHRISTMAS_STAR_HEIGHT,
  CHRISTMAS_TREE_LOOK,
  CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP,
  CHRISTMAS_TREE_RADIAL_SEGMENTS,
  CHRISTMAS_TRUNK_RADIAL_SEGMENTS,
} from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { GrowingTreeConfig } from "@/core/world/growingTree";
import { crownTierOffsets, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { createMatteMaterial } from "../geometry";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "./christmasSceneNames";

/*
 * MFW-100: the placeholder clay tree. Geometry is independent of the band count: a band change or growth only moves the meshes
 * and rewrites the skirt matrices (applyChristmasTreeLayout, allocation-free). Every material is the shared lit matte program.
 */

export interface ChristmasTreeAssets {
  readonly trunk: Mesh;
  readonly crown: Mesh;
  readonly skirt: InstancedMesh;
  /** MFW-173: the tiers of the bands only an overview shows (the skirt's geometry and material; no draw call without them). */
  readonly plainSkirt: InstancedMesh;
  readonly star: Mesh;
  readonly ground: Mesh;
  /** MFW-102: the plaza ring path (a plain mesh on the snow ground, same lit matte program). */
  readonly ringPath: Mesh;
  /** trunk, crown, skirt, star, ground, ringPath (6). */
  readonly geometries: readonly BufferGeometry[];
  /** foliage (crown + skirt), trunk, star, snow, ringPath (5). */
  readonly materials: readonly MeshStandardMaterial[];
  /**
   * Disposes each geometry, material and both skirt InstancedMeshes (once per call). No latch: three's dispose() is safe to call
   * again, and StrictMode's simulated unmount must not turn the real unmount into a no-op (three re-uploads after a dispose).
   */
  dispose(): void;
}

const OPEN_ENDED = true;
/** Most tiers an overview adds to the mounted ones. */
export const OVERVIEW_PLAIN_TIER_CAP = (2 * CHRISTMAS_OVERVIEW_BAND_RADIUS + 1) * CHRISTMAS_TREE.skirtTiersPerBand;
const HEIGHT_SEGMENTS = 1;
/** One ring of quads across the ring path width (technical). */
const RING_PHI_SEGMENTS = 1;

/** Open frustum with its base at y = 0. */
function frustum(top: number, bottom: number, height: number, segments: number): CylinderGeometry {
  const g = new CylinderGeometry(top, bottom, height, segments, HEIGHT_SEGMENTS, OPEN_ENDED);
  g.translate(0, height / 2, 0);
  return g;
}

/** Five-point star, top point on +Y, centred on its vertical span and on its depth (faces +Z). */
function starGeometry(): ExtrudeGeometry {
  const { points, outerRadius, innerRadius, depth } = CHRISTMAS_TREE_LOOK.star;
  const shape = new Shape();
  const corners = points * 2;
  for (let i = 0; i < corners; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    if (i === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  shape.closePath();
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  // Span [outerRadius − STAR_HEIGHT, outerRadius] → [−STAR_HEIGHT/2, STAR_HEIGHT/2]; depth [0, depth] → centred.
  g.translate(0, CHRISTMAS_STAR_HEIGHT / 2 - outerRadius, -depth / 2);
  return g;
}

function crownGeometry(tree: GrowingTreeConfig): BufferGeometry {
  const offsets = crownTierOffsets(tree);
  const parts = tree.crownTiers.map((tier, t) => {
    const g = new CylinderGeometry(tier.topRadius, tier.bottomRadius, tier.height, CHRISTMAS_TREE_RADIAL_SEGMENTS, HEIGHT_SEGMENTS, OPEN_ENDED);
    g.translate(0, offsets[t] + tier.height / 2, 0);
    return g;
  });
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (merged === null) throw new Error("crown geometry merge failed");
  return merged;
}

export function createChristmasTreeAssets(tree: GrowingTreeConfig): ChristmasTreeAssets {
  const foliage = createMatteMaterial(CHRISTMAS_TREE_LOOK.foliage);
  const trunkMaterial = createMatteMaterial(CHRISTMAS_TREE_LOOK.trunk);
  const starMaterial = createMatteMaterial(CHRISTMAS_TREE_LOOK.star.material);
  const snow = createMatteMaterial(CHRISTMAS_SNOW_GROUND.material);
  const ringPathMaterial = createMatteMaterial(CHRISTMAS_PLAZA.ringPath.material);

  const trunkGeometry = frustum(CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_TREE_LOOK.trunkRadius, tree.trunkHeight, CHRISTMAS_TRUNK_RADIAL_SEGMENTS);
  const crownGeom = crownGeometry(tree);
  const s = tree.skirtTier;
  const skirtGeometry = frustum(s.topRadius, s.bottomRadius, s.height, CHRISTMAS_TREE_RADIAL_SEGMENTS);
  const starGeom = starGeometry();
  const groundGeometry = new CircleGeometry(CHRISTMAS_SNOW_GROUND.radius, CHRISTMAS_SNOW_GROUND.segments).rotateX(-Math.PI / 2);
  const ringPathGeometry = new RingGeometry(
    CHRISTMAS_PLAZA.radius - CHRISTMAS_PLAZA.ringPath.width,
    CHRISTMAS_PLAZA.radius,
    CHRISTMAS_PLAZA.ringPath.segments,
    RING_PHI_SEGMENTS,
  ).rotateX(-Math.PI / 2);

  const trunk = new Mesh(trunkGeometry, trunkMaterial);
  trunk.name = CHRISTMAS_SCENE_OBJECT_NAMES.trunk;
  const crown = new Mesh(crownGeom, foliage);
  crown.name = CHRISTMAS_SCENE_OBJECT_NAMES.crown;
  const skirt = new InstancedMesh(skirtGeometry, foliage, CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP);
  skirt.name = CHRISTMAS_SCENE_OBJECT_NAMES.skirt;
  skirt.count = 0;
  const plainSkirt = new InstancedMesh(skirtGeometry, foliage, OVERVIEW_PLAIN_TIER_CAP);
  plainSkirt.name = CHRISTMAS_SCENE_OBJECT_NAMES.plainSkirt;
  plainSkirt.count = 0;
  const star = new Mesh(starGeom, starMaterial);
  star.name = CHRISTMAS_SCENE_OBJECT_NAMES.star;
  const ground = new Mesh(groundGeometry, snow);
  ground.name = CHRISTMAS_SCENE_OBJECT_NAMES.ground;
  const ringPath = new Mesh(ringPathGeometry, ringPathMaterial);
  ringPath.name = CHRISTMAS_SCENE_OBJECT_NAMES.ringPath;
  trunk.position.y = tree.groundY;
  ground.position.y = tree.groundY;
  ringPath.position.y = tree.groundY + CHRISTMAS_PLAZA.ringPath.liftY;

  const geometries = Object.freeze([trunkGeometry, crownGeom, skirtGeometry, starGeom, groundGeometry, ringPathGeometry]);
  const materials = Object.freeze([foliage, trunkMaterial, starMaterial, snow, ringPathMaterial]);
  return {
    trunk,
    crown,
    skirt,
    plainSkirt,
    star,
    ground,
    ringPath,
    geometries,
    materials,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      skirt.dispose();
      plainSkirt.dispose();
    },
  };
}

/** Shadow flags of the tier: the tree meshes cast, the snow ground and the ring path receive. Set on the objects (R3F does not own primitives). */
export function applyChristmasTreeShadows(assets: ChristmasTreeAssets, shadows: boolean, skirtsCast = shadows): void {
  assets.trunk.castShadow = shadows;
  assets.crown.castShadow = shadows;
  assets.skirt.castShadow = shadows && skirtsCast; // the plain tiers of an overview never cast one
  assets.star.castShadow = shadows;
  assets.ground.receiveShadow = shadows;
  assets.ringPath.receiveShadow = shadows;
}

/** Module-level scratch: applying a layout allocates nothing. */
const SCRATCH = new Matrix4();

/** Moves the meshes to the layout's Ys and writes one skirt instance per mounted skirt tier. Never called per frame. */
export function applyChristmasTreeLayout(assets: ChristmasTreeAssets, layout: GrowingTreeLayout): void {
  const ys = layout.skirtTierBaseYs;
  if (ys.length > CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP) {
    throw new RangeError(`${ys.length} skirt tiers exceed the cap ${CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP}`);
  }
  // Trunk, ground and ring path stay at groundY (set once in createChristmasTreeAssets: groundY never changes with N).
  assets.crown.position.y = layout.crownBaseY;
  assets.star.position.y = layout.treeTopY + CHRISTMAS_STAR_HEIGHT / 2;
  writeSkirt(assets.skirt, ys);
  writeSkirt(assets.plainSkirt, layout.plainTierBaseYs);
}

function writeSkirt(skirt: InstancedMesh, ys: readonly number[]): void {
  for (let i = 0; i < ys.length; i++) skirt.setMatrixAt(i, SCRATCH.makeTranslation(0, ys[i], 0));
  skirt.count = ys.length;
  skirt.instanceMatrix.needsUpdate = true;
  skirt.computeBoundingSphere();
}

/**
 * Main-pass draw calls of the mounted tree: trunk + ground + ring path, crown + star, one for all skirt tiers and one for the plain
 * tiers of an overview.
 */
export function christmasTreeDrawCalls(layout: GrowingTreeLayout): number {
  const skirts = (layout.skirtTierBaseYs.length > 0 ? 1 : 0) + (layout.plainTierBaseYs.length > 0 ? 1 : 0);
  return (layout.baseMounted ? 3 : 0) + (layout.crownMounted ? 2 : 0) + skirts;
}
