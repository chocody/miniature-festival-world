import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Camera,
} from "three";
import {
  CHRISTMAS_TREE_BULB,
  CHRISTMAS_TREE_BULB_COLORS,
  CHRISTMAS_TREE_BULB_TIER_SHIFT,
  CHRISTMAS_TREE_GARLAND,
  CHRISTMAS_TREE_LIGHT_LOOK,
  CHRISTMAS_TREE_LIGHT_NAMES,
  CHRISTMAS_TREE_LIGHT_WAVE,
  CHRISTMAS_TREE_PLAIN_BULB,
  CHRISTMAS_TREE_WIRE,
} from "@/config/events/christmas.lights.config";
import { CHRISTMAS_OVERVIEW_BAND_RADIUS } from "@/config/events/christmas.overview.config";
import type { LightPresetId } from "@/config/look.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { treeLightBoost, type TreeLightWaveState } from "@/core/effects/treeLightWave";
import type { GrowingTreeConfig } from "@/core/world/growingTree";
import type { GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { garlandBulbPosition, garlandPointInto, maxTreeSwags, treeGarlands, type TreeGarland, type TreeLightDensity } from "@/core/world/treeLights";
import { NO_RAYCAST } from "../blobShadowMeshes";
import { createMatteMaterial } from "../geometry";

/*
 * MFW-169: the fairy lights' two InstancedMeshes, one draw call each for every garland of the mounted bands. A bulb is a camera-facing
 * quad that draws the bulb and its glow together (premultiplied: the bulb covers, the glow adds), so the glow costs no second mesh.
 * The wire is a flat ribbon with the tree's lit matte program. A preset change sets uniforms; a wave rewrites one float per bulb.
 */

const BULB_VERTEX = /* glsl */ `
uniform float uRadius;
uniform float uGlowRadius;
uniform float uGrow;
uniform float uGlow;
uniform float uWaveGlow;
uniform float uLit;
uniform float uLift;
uniform float uSideGlow;
uniform float uMinFacing;
attribute float aBoost;
varying vec2 vPoint;
varying vec3 vTint;
varying float vLight;
varying float vGlow;
varying float vSize;
void main() {
  vTint = instanceColor;
  vLight = min(uLit + aBoost, 1.);
  vec4 centre = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
  vec3 outward = normalize(vec3(instanceMatrix[3].x, 0., instanceMatrix[3].z));
  float facing = clamp((modelViewMatrix * vec4(outward, 0.)).z, 0., 1.);
  vGlow = (uGlow + uWaveGlow * aBoost) * mix(uSideGlow, 1., facing);
  vSize = 1. + uGrow * aBoost;
  float extent = (vGlow > 0. ? uGlowRadius : uRadius + uRadius) * vSize;
  vPoint = position.xy * extent;
  centre.xy += vPoint;
  // Depth along the cone's tangent plane, so the surface does not cut the glow in half; the shape on screen stays round.
  vec3 normal = normalize((modelViewMatrix * instanceMatrix * vec4(0., 0., 1., 0.)).xyz);
  centre.z += uLift * (1. - facing) - dot(normal.xy, vPoint) / max(normal.z, uMinFacing);
  gl_Position = projectionMatrix * centre;
}
`;

const BULB_FRAGMENT = /* glsl */ `
uniform float uRadius;
uniform float uGlowRadius;
uniform float uHotCentre;
uniform vec3 uGlowTint;
uniform vec3 uPlainTint;
uniform float uPlainMix;
varying vec2 vPoint;
varying vec3 vTint;
varying float vLight;
varying float vGlow;
varying float vSize;
void main() {
  float r = length(vPoint) / vSize;
  float edge = fwidth(r);
  float bulb = 1. - smoothstep(uRadius - edge, uRadius + edge, r);
  float falloff = max(1. - r / uGlowRadius, 0.);
  float glow = falloff * falloff * vGlow;
  float centre = max(1. - r / uRadius, 0.);
  vec3 plain = mix(vTint, uPlainTint, uPlainMix);
  vec3 lit = mix(vTint, vec3(1.), uHotCentre * centre);
  gl_FragColor = vec4(mix(vTint * uGlowTint, mix(plain, lit, vLight), bulb), 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * min(bulb + glow, 1.), bulb);
}
`;

const QUAD_SIZE = 2; // position.xy in [-1, 1]
/** Bands with a wire at once: the tree's own mounted window. */
export const TREE_LIGHT_BAND_CAP = 2 * ZONE_STREAM_LOAD_RADIUS + 1;
/** Bands with bulbs at once: those and an overview's plain bands (MFW-173). */
const TREE_BULB_BAND_CAP = TREE_LIGHT_BAND_CAP + 2 * CHRISTMAS_OVERVIEW_BAND_RADIUS + 1;

export interface ChristmasTreeLightAssets {
  readonly bulbs: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  readonly wire: InstancedMesh;
  /** One float per bulb: the wave's extra light. */
  readonly boost: InstancedBufferAttribute;
  readonly density: TreeLightDensity;
  /** Bulbs of the drawn mounted bands, and those plus the bulbs of an overview's plain bands (MFW-173). */
  nearBulbs: number;
  allBulbs: number;
  /** Disposes the geometries, the materials and both meshes. No latch (as the tree's assets: StrictMode-safe). */
  dispose(): void;
}

function lightMesh<M extends InstancedMesh>(mesh: M, name: string): M {
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false; // the tree is always in view
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.raycast = NO_RAYCAST; // a tap goes to the ornament or the tree behind
  return mesh;
}

export function createChristmasTreeLightAssets(tree: GrowingTreeConfig, density: TreeLightDensity): ChristmasTreeLightAssets {
  const swags = maxTreeSwags(tree, TREE_LIGHT_BAND_CAP);
  const bulbCap = maxTreeSwags(tree, TREE_BULB_BAND_CAP) * density.bulbsPerSwag;
  const bulbGeometry = new PlaneGeometry(QUAD_SIZE, QUAD_SIZE);
  const boost = new InstancedBufferAttribute(new Float32Array(bulbCap), 1);
  boost.setUsage(DynamicDrawUsage);
  bulbGeometry.setAttribute("aBoost", boost);
  const bulbMaterial = new ShaderMaterial({
    vertexShader: BULB_VERTEX,
    fragmentShader: BULB_FRAGMENT,
    uniforms: {
      uRadius: { value: CHRISTMAS_TREE_BULB.radius },
      uGlowRadius: { value: CHRISTMAS_TREE_BULB.glowRadius },
      uGrow: { value: CHRISTMAS_TREE_BULB.waveGrow },
      uWaveGlow: { value: CHRISTMAS_TREE_BULB.waveGlow },
      uHotCentre: { value: CHRISTMAS_TREE_BULB.hotCentre },
      uSideGlow: { value: CHRISTMAS_TREE_BULB.sideGlow },
      uLift: { value: CHRISTMAS_TREE_BULB.sideLift },
      uMinFacing: { value: CHRISTMAS_TREE_BULB.minFacing },
      uGlowTint: { value: new Color(CHRISTMAS_TREE_BULB.glowTint) },
      uPlainTint: { value: new Color(CHRISTMAS_TREE_PLAIN_BULB.tint) },
      uPlainMix: { value: CHRISTMAS_TREE_PLAIN_BULB.mix },
      uLit: { value: 0 },
      uGlow: { value: 0 },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    toneMapped: false,
  });
  const bulbs = lightMesh(new InstancedMesh(bulbGeometry, bulbMaterial, bulbCap), CHRISTMAS_TREE_LIGHT_NAMES.bulbs);
  bulbs.instanceColor = new InstancedBufferAttribute(new Float32Array(bulbCap * 3), 3);

  const wireGeometry = new PlaneGeometry(1, 1);
  const wireMaterial = createMatteMaterial(CHRISTMAS_TREE_WIRE.material);
  const wire = lightMesh(new InstancedMesh(wireGeometry, wireMaterial, swags * density.wireSegmentsPerSwag), CHRISTMAS_TREE_LIGHT_NAMES.wire);
  return {
    bulbs,
    wire,
    boost,
    density,
    nearBulbs: 0,
    allBulbs: 0,
    dispose() {
      bulbGeometry.dispose();
      bulbMaterial.dispose();
      bulbs.dispose();
      wireGeometry.dispose();
      wireMaterial.dispose();
      wire.dispose();
    },
  };
}

/** Module scratch (never escapes). */
const matrix = new Matrix4();
const from = new Vector3();
const to = new Vector3();
const along = new Vector3();
const across = new Vector3();
const outward = new Vector3();
const tint = new Color();

/** Bulbs and ribbon face out along the cone's normal. */
const coneSlope = ({ tier }: TreeGarland) => (tier.bottomRadius - tier.topRadius) / tier.height;

/** Writes every `step`-th bulb of a garland from instance `bulb` on; returns the next free instance. */
function writeGarlandBulbs(assets: ChristmasTreeLightAssets, g: TreeGarland, bulb: number, step: number): number {
  const { bulbs, density } = assets;
  const { bulbsPerSwag } = density;
  for (let k = 0; k < g.swags * bulbsPerSwag; k += step) {
    garlandPointInto(g, garlandBulbPosition(k, bulbsPerSwag), CHRISTMAS_TREE_GARLAND, from);
    outward.set(from.x, 0, from.z).normalize();
    along.set(outward.z, 0, -outward.x);
    outward.setY(coneSlope(g)).normalize();
    bulbs.setMatrixAt(bulb, matrix.makeBasis(along, across.crossVectors(outward, along), outward).setPosition(from));
    const c = (k + g.tierId * CHRISTMAS_TREE_BULB_TIER_SHIFT) % CHRISTMAS_TREE_BULB_COLORS.length;
    bulbs.setColorAt(bulb++, tint.set(CHRISTMAS_TREE_BULB_COLORS[c]));
  }
  return bulb;
}

/**
 * Writes every garland of the drawn mounted bands, then the bulbs of an overview's plain bands (every `plainBulbStep`-th). Called when the
 * layout or the tier changes, never per frame. Shows the ordinary lights; setChristmasTreeLightsFar switches to the overview's.
 */
export function applyChristmasTreeLights(
  assets: ChristmasTreeLightAssets,
  tree: GrowingTreeConfig,
  layout: GrowingTreeLayout,
  plainBulbStep = 1,
): void {
  const { bulbs, wire, density } = assets;
  const { wireSegmentsPerSwag } = density;
  let bulb = 0;
  let segment = 0;
  for (const g of treeGarlands(tree, layout.drawnBands, layout.bandCount)) {
    const slope = coneSlope(g);
    bulb = writeGarlandBulbs(assets, g, bulb, 1);
    garlandPointInto(g, 0, CHRISTMAS_TREE_GARLAND, from);
    for (let k = 1; k <= g.swags * wireSegmentsPerSwag; k++) {
      garlandPointInto(g, k / wireSegmentsPerSwag, CHRISTMAS_TREE_GARLAND, to);
      along.subVectors(to, from);
      outward.set(from.x + to.x, 0, from.z + to.z).normalize().setY(slope);
      across.crossVectors(outward, along).normalize();
      outward.crossVectors(along, across).normalize();
      matrix.makeBasis(along, across.multiplyScalar(CHRISTMAS_TREE_WIRE.width), outward);
      wire.setMatrixAt(segment++, matrix.setPosition(from.add(to).divideScalar(2)));
      from.copy(to);
    }
  }
  assets.nearBulbs = bulb;
  for (const g of treeGarlands(tree, layout.plainBands, layout.bandCount)) bulb = writeGarlandBulbs(assets, g, bulb, plainBulbStep);
  assets.allBulbs = bulb;
  bulbs.count = assets.nearBulbs;
  wire.count = segment;
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  wire.instanceMatrix.needsUpdate = true;
}

/**
 * MFW-173: far out, the wire (about a pixel wide there) goes and the plain bands' bulbs show; close up it is the other way round. Never
 * both, so the lights stay inside the scene's budget on the way. Returns true when it changed something.
 */
export function setChristmasTreeLightsFar(assets: ChristmasTreeLightAssets, far: boolean): boolean {
  const count = far ? assets.allBulbs : assets.nearBulbs;
  if (assets.wire.visible === !far && assets.bulbs.count === count) return false;
  assets.wire.visible = !far;
  assets.bulbs.count = count;
  return true;
}

/** Lit at night, plain by day: two uniforms, nothing is recompiled. */
export function applyChristmasTreeLightPreset(assets: ChristmasTreeLightAssets, preset: LightPresetId): void {
  const { uniforms } = assets.bulbs.material;
  uniforms.uLit.value = CHRISTMAS_TREE_LIGHT_LOOK[preset].lit;
  uniforms.uGlow.value = CHRISTMAS_TREE_LIGHT_LOOK[preset].glow;
}

const MATRIX_FLOATS = 16;
const MATRIX_Y = 13;

/** Per frame of a wave, allocation-free: one float per bulb from its height. */
export function writeTreeLightBoost(assets: ChristmasTreeLightAssets, wave: TreeLightWaveState): void {
  const ys = assets.bulbs.instanceMatrix.array;
  const out = assets.boost.array;
  for (let i = 0; i < assets.bulbs.count; i++) {
    out[i] = treeLightBoost(wave, ys[i * MATRIX_FLOATS + MATRIX_Y], CHRISTMAS_TREE_LIGHT_WAVE);
  }
  assets.boost.needsUpdate = true;
}

export interface VisibleLightRange {
  low: number;
  high: number;
}

/** Heights of the lowest and highest bulb inside the camera's view; false when none is. */
export function visibleTreeLightRange(assets: ChristmasTreeLightAssets, camera: Camera, out: VisibleLightRange): boolean {
  const { bulbs } = assets;
  const m = bulbs.instanceMatrix.array;
  camera.updateMatrixWorld();
  bulbs.updateWorldMatrix(true, false);
  camera.getWorldDirection(along);
  out.low = Number.POSITIVE_INFINITY;
  out.high = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < bulbs.count; i++) {
    const o = i * MATRIX_FLOATS;
    from.set(m[o + 12], m[o + MATRIX_Y], m[o + 14]);
    if (from.x * along.x + from.z * along.z > 0) continue; // the far side of the tree
    const y = from.y;
    if (Math.abs(from.applyMatrix4(bulbs.matrixWorld).project(camera).y) > 1) continue;
    out.low = Math.min(out.low, y);
    out.high = Math.max(out.high, y);
  }
  return out.high >= out.low;
}
