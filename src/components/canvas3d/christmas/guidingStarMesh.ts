import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import {
  CHRISTMAS_GUIDING_STAR_LOOK,
  CHRISTMAS_GUIDING_STAR_NAME,
  CHRISTMAS_GUIDING_STAR_PRESETS,
  CHRISTMAS_GUIDING_STAR_TRAIL,
} from "@/config/events/christmas.guidingStar.config";
import type { LightPresetId } from "@/config/look.config";
import type { GuidingStarState } from "@/core/effects/guidingStar";
import { writeGuidingSparkAt, type GuidingSparkFrame, type GuidingTrail } from "@/core/effects/guidingTrail";
import { NO_RAYCAST } from "../blobShadowMeshes";

/*
 * MFW-170: the guiding star, its glow and its sparkles as camera-facing quads in one draw call (premultiplied, like the fairy lights: the
 * star covers, the glow adds). Each quad has a point on the tree and a shift in the view plane. Hidden, with no draw call, while idle.
 */

const VERTEX = /* glsl */ `
uniform float uLift;
uniform float uGlowReach;
attribute vec3 aCentre;
attribute vec4 aQuad; // shift right, shift up, size, spin (a sparkle: below -9.)
varying vec2 vPoint;
varying float vStar;
void main() {
  vStar = aQuad.w > -9. ? 1. : 0.;
  vPoint = position.xy * mix(1., uGlowReach, vStar);
  float spin = aQuad.w * vStar;
  vec4 centre = modelViewMatrix * vec4(aCentre, 1.);
  centre.xy += aQuad.xy + mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * vPoint * aQuad.z;
  centre.z += uLift;
  gl_Position = projectionMatrix * centre;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uInner;
uniform float uRound;
uniform float uGlowReach;
uniform float uGlow;
uniform float uGlowCover;
uniform vec3 uCore;
uniform vec3 uGold;
uniform vec3 uEdge;
uniform vec3 uGlowTint;
uniform vec3 uSparkle;
varying vec2 vPoint;
varying float vStar;
const float SECTOR = acos(-1.) / 5.;
/** Signed distance to a five-pointed star with a point up and points at distance 1. */
float starDistance(vec2 p) {
  float a = mod(atan(p.x, p.y) + SECTOR, SECTOR + SECTOR) - SECTOR;
  vec2 q = length(p) * vec2(cos(a), abs(sin(a)));
  vec2 tip = vec2(1., 0.);
  vec2 edge = uInner * vec2(cos(SECTOR), sin(SECTOR)) - tip;
  vec2 to = q - tip;
  vec2 off = to - edge * clamp(dot(to, edge) / dot(edge, edge), 0., 1.);
  return length(off) * sign(edge.x * to.y - edge.y * to.x) * -1.;
}
void main() {
  vec3 tint;
  float cover;
  float glow;
  if (vStar > 0.) {
    float d = starDistance(vPoint) - uRound;
    float soft = fwidth(d);
    cover = 1. - smoothstep(-soft, soft, d);
    float r = length(vPoint);
    float falloff = max(1. - r / uGlowReach, 0.);
    glow = falloff * falloff * uGlow;
    vec3 gold = mix(uGold, uCore, smoothstep(1., 0., r));
    tint = mix(uGlowTint, mix(uEdge, gold, smoothstep(0., uRound, -d)), cover);
  } else {
    vec2 q = sqrt(abs(vPoint));
    float glint = max(1. - q.x - q.y, 0.);
    float halo = max(1. - length(vPoint), 0.);
    cover = smoothstep(0., uRound, glint);
    glow = halo * halo * uGlow * uInner;
    tint = mix(uGlowTint, uSparkle, cover);
  }
  gl_FragColor = vec4(tint, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * min(cover + glow, 1.), max(cover, glow * uGlowCover));
}
`;

const QUAD_SIZE = 2; // position.xy in [-1, 1]
const CENTRE_ITEM = 3;
const QUAD_ITEM = 4;
/** Marks a sparkle in the spin slot (the shader's test is -9). */
const SPARKLE = -10;

export interface GuidingStarMesh {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly centre: InstancedBufferAttribute;
  readonly quad: InstancedBufferAttribute;
  /** No latch (as the tree's assets: StrictMode-safe). */
  dispose(): void;
}

export function createGuidingStarMesh(sparkles: number): GuidingStarMesh {
  const plane = new PlaneGeometry(QUAD_SIZE, QUAD_SIZE);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.getIndex());
  geometry.setAttribute("position", plane.getAttribute("position"));
  const capacity = sparkles + 1;
  const centre = new InstancedBufferAttribute(new Float32Array(capacity * CENTRE_ITEM), CENTRE_ITEM);
  const quad = new InstancedBufferAttribute(new Float32Array(capacity * QUAD_ITEM), QUAD_ITEM);
  centre.setUsage(DynamicDrawUsage);
  quad.setUsage(DynamicDrawUsage);
  geometry.setAttribute("aCentre", centre);
  geometry.setAttribute("aQuad", quad);
  geometry.instanceCount = 0;
  const look = CHRISTMAS_GUIDING_STAR_LOOK;
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uLift: { value: look.lift },
      uInner: { value: look.inner },
      uRound: { value: look.round },
      uGlowReach: { value: look.glowReach },
      uGlow: { value: 0 },
      uGlowCover: { value: 0 },
      uCore: { value: new Color(look.core) },
      uGold: { value: new Color(look.gold) },
      uEdge: { value: new Color(look.edge) },
      uGlowTint: { value: new Color(look.glow) },
      uSparkle: { value: new Color(look.sparkle) },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = CHRISTMAS_GUIDING_STAR_NAME;
  mesh.visible = false; // no draw call while idle
  mesh.frustumCulled = false; // the quads move; the cached bounding sphere would be stale
  mesh.renderOrder = 1; // over the fairy lights, which are transparent too
  mesh.raycast = NO_RAYCAST; // a tap goes to the ornament or the tree behind
  return {
    mesh,
    centre,
    quad,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

export function applyGuidingStarPreset(m: GuidingStarMesh, preset: LightPresetId): void {
  const { uniforms } = m.mesh.material;
  uniforms.uGlow.value = CHRISTMAS_GUIDING_STAR_PRESETS[preset].glow;
  uniforms.uGlowCover.value = CHRISTMAS_GUIDING_STAR_PRESETS[preset].glowCover;
}

/** Module scratch (never escapes). */
const spark: GuidingSparkFrame = { right: 0, up: 0, size: 0 };

function put(m: GuidingStarMesh, i: number, angleRad: number, radius: number, depth: number, right: number, up: number, size: number, spin: number) {
  m.centre.setXYZ(i, radius * Math.sin(angleRad), -depth, radius * Math.cos(angleRad));
  m.quad.setXYZW(i, right, up, size, spin);
}

/** Per frame while it is alive, allocation-free: the sparkles, then the star over them. The mesh stands at the top of tier 0. */
export function writeGuidingStar(m: GuidingStarMesh, s: GuidingStarState, t: GuidingTrail): void {
  let n = 0;
  for (let i = 0; i < t.pool.capacity; i++) {
    const e = t.pool.entryAt(i);
    if (!e.active) continue;
    writeGuidingSparkAt(e.state, s.clockMs - e.startedAtMs, CHRISTMAS_GUIDING_STAR_TRAIL, spark);
    put(m, n++, e.state.angleRad, e.state.radius, e.state.depth, spark.right, spark.up, spark.size, SPARKLE);
  }
  if (s.phase !== "idle") put(m, n++, s.angleRad, s.radius, s.depth, 0, 0, s.scale * CHRISTMAS_GUIDING_STAR_LOOK.radius, s.spinRad);
  m.mesh.geometry.instanceCount = n;
  m.mesh.visible = n > 0;
  m.centre.needsUpdate = true;
  m.quad.needsUpdate = true;
}
