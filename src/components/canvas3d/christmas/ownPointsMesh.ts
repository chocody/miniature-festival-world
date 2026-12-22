import { Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { CHRISTMAS_OWN_POINT_LOOK, CHRISTMAS_OWN_POINT_PRESETS, CHRISTMAS_OWN_POINTS_NAME } from "@/config/events/christmas.overview.config";
import type { LightPresetId } from "@/config/look.config";
import { MY_CREATIONS_MAX_ENTRIES } from "@/config/myCreations.config";
import type { OwnTreePoint } from "@/core/world/ownTreePoints";
import { NO_RAYCAST } from "../blobShadowMeshes";

/*
 * MFW-173: this device's own ornaments in the overview: camera-facing gold points in one draw call (premultiplied: the point covers, its
 * glow adds). Their size is in CSS px. They are drawn over the tree, and fainter on its far side.
 */

const VERTEX = /* glsl */ `
uniform float uPxToWorld;
uniform float uReach;
uniform float uShow;
uniform float uFarSide;
attribute vec3 aCentre;
varying vec2 vPoint;
varying float vStrength;
void main() {
  vPoint = position.xy * uReach;
  vec4 centre = modelViewMatrix * vec4(aCentre, 1.);
  float facing = (modelViewMatrix * vec4(aCentre.x, 0., aCentre.z, 0.)).z;
  vStrength = uShow * (facing < 0. ? uFarSide : 1.);
  centre.xy += vPoint * uPxToWorld;
  gl_Position = projectionMatrix * centre;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uRadius;
uniform float uRim;
uniform float uReach;
uniform float uGlow;
uniform float uGlowCover;
uniform vec3 uCore;
uniform vec3 uGold;
uniform vec3 uRimTint;
uniform vec3 uGlowTint;
varying vec2 vPoint;
varying float vStrength;
void main() {
  float r = length(vPoint);
  float soft = fwidth(r);
  float cover = 1. - smoothstep(uRadius + uRim - soft, uRadius + uRim + soft, r);
  float falloff = max(1. - r / uReach, 0.);
  float glow = falloff * falloff * uGlow;
  vec3 body = mix(mix(uCore, uGold, smoothstep(0., uRadius, r)), uRimTint, smoothstep(uRadius - soft, uRadius + soft, r));
  gl_FragColor = vec4(mix(uGlowTint, body, cover), 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * min(cover + glow, 1.), max(cover, glow * uGlowCover)) * vStrength;
}
`;

const QUAD_SIZE = 2; // position.xy in [-1, 1]
const CENTRE_ITEM = 3;

export interface OwnPointsMesh {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly centre: InstancedBufferAttribute;
  /** No latch (as the tree's assets: StrictMode-safe). */
  dispose(): void;
}

export function createOwnPointsMesh(): OwnPointsMesh {
  const plane = new PlaneGeometry(QUAD_SIZE, QUAD_SIZE);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.getIndex());
  geometry.setAttribute("position", plane.getAttribute("position"));
  const centre = new InstancedBufferAttribute(new Float32Array(MY_CREATIONS_MAX_ENTRIES * CENTRE_ITEM), CENTRE_ITEM);
  geometry.setAttribute("aCentre", centre);
  geometry.instanceCount = 0;
  const look = CHRISTMAS_OWN_POINT_LOOK;
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uPxToWorld: { value: 0 },
      uShow: { value: 0 },
      uFarSide: { value: look.farSide },
      uRadius: { value: look.radiusPx },
      uRim: { value: look.rimPx },
      uReach: { value: look.glowPx },
      uGlow: { value: 0 },
      uGlowCover: { value: 0 },
      uCore: { value: new Color(look.core) },
      uGold: { value: new Color(look.gold) },
      uRimTint: { value: new Color(look.rim) },
      uGlowTint: { value: new Color(look.glow) },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = CHRISTMAS_OWN_POINTS_NAME;
  mesh.visible = false;
  mesh.frustumCulled = false; // the quads are placed in the shader
  mesh.renderOrder = 1; // over the fairy lights, which are transparent too
  mesh.raycast = NO_RAYCAST;
  return {
    mesh,
    centre,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

export function applyOwnPointsPreset(m: OwnPointsMesh, preset: LightPresetId): void {
  const { uniforms } = m.mesh.material;
  uniforms.uGlow.value = CHRISTMAS_OWN_POINT_PRESETS[preset].glow;
  uniforms.uGlowCover.value = CHRISTMAS_OWN_POINT_PRESETS[preset].glowCover;
}

/** The mesh stands at the top of tier 0. A point with no known side sits on the trunk's axis, so it is in the middle from every side. */
export function writeOwnPoints(m: OwnPointsMesh, points: readonly OwnTreePoint[]): void {
  const count = Math.min(points.length, MY_CREATIONS_MAX_ENTRIES);
  for (let i = 0; i < count; i++) {
    const { depth, radius, angleRad } = points[i];
    m.centre.setXYZ(i, angleRad === null ? 0 : radius * Math.sin(angleRad), -depth, angleRad === null ? 0 : radius * Math.cos(angleRad));
  }
  m.mesh.geometry.instanceCount = count;
  m.centre.needsUpdate = true;
}

/** Per frame while the overview shows: `show` 0 → 1 as the camera pulls back. */
export function showOwnPoints(m: OwnPointsMesh, zoom: number, show: number): void {
  const { uniforms } = m.mesh.material;
  uniforms.uPxToWorld.value = 1 / zoom;
  uniforms.uShow.value = show;
  m.mesh.visible = show > 0 && m.mesh.geometry.instanceCount > 0;
}
