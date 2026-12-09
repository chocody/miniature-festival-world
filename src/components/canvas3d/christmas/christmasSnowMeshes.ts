import { InstancedMesh, Matrix4, type BufferGeometry, type MeshBasicMaterial } from "three";
import { CHRISTMAS_SNOW_FAN, CHRISTMAS_SNOWFALL_LOOK, CHRISTMAS_SNOWFALL_NAME } from "@/config/events/christmas.snow.config";
import type { LightPresetId } from "@/config/look.config";
import { buildCrossedFanData, createMoteFrameOut, type MoteFrameOut } from "@/core/world/moteFan";
import { snowFlakeFrameInto, type SnowFlakeAnchor, type SnowfallSpec } from "@/core/world/snowfall";
import { createFanMaterial, createVertexAlphaGeometry, NO_RAYCAST } from "../blobShadowMeshes";

/** MFW-123: the snow's geometry, material and writer, built from the AmbientLife mote pieces (no new kind of material). */

export interface ChristmasSnowAssets {
  readonly mesh: InstancedMesh;
  readonly geometry: BufferGeometry;
  readonly material: MeshBasicMaterial;
  dispose(): void;
}

/** The river motes' crossed soft fan (24 triangles for the 8 × 1 fan). */
export function createChristmasSnowGeometry(): BufferGeometry {
  return createVertexAlphaGeometry(buildCrossedFanData(CHRISTMAS_SNOW_FAN));
}

/** A preset switch recolours the same material (a uniform change: nothing is re-created or recompiled). */
export function applyChristmasSnowLook(material: MeshBasicMaterial, preset: LightPresetId): void {
  const look = CHRISTMAS_SNOWFALL_LOOK[preset];
  material.color.set(look.color);
  material.opacity = look.opacity;
}

/** One draw call for every flake: never culled, no shadows, never takes taps. Null for 0 flakes (LOW creates nothing). */
export function createChristmasSnowAssets(count: number, preset: LightPresetId): ChristmasSnowAssets | null {
  if (!Number.isInteger(count) || count < 0) throw new RangeError("flake count must be an integer >= 0");
  if (count === 0) return null;
  const geometry = createChristmasSnowGeometry();
  const material = createFanMaterial({ ...CHRISTMAS_SNOWFALL_LOOK[preset], additive: false });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = CHRISTMAS_SNOWFALL_NAME;
  mesh.count = count;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.raycast = NO_RAYCAST;
  return {
    mesh,
    geometry,
    material,
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

/** Shows or hides the whole snowfall (the plaza leaves the mounted window). */
export function setChristmasSnowVisible(assets: ChristmasSnowAssets, visible: boolean): void {
  assets.mesh.visible = visible;
}

export interface SnowWriteScratch {
  readonly frame: MoteFrameOut;
  readonly matrix: Matrix4;
}

export function createSnowWriteScratch(): SnowWriteScratch {
  return { frame: createMoteFrameOut(), matrix: new Matrix4() };
}

/** Allocation-free per-frame writer of every flake (snowFlakeFrameInto → uniform scale + position). */
export function writeSnowInstances(
  mesh: InstancedMesh,
  anchors: readonly SnowFlakeAnchor[],
  timeMs: number,
  animated: boolean,
  groundY: number,
  spec: SnowfallSpec,
  scratch: SnowWriteScratch,
): void {
  const f = scratch.frame;
  for (let i = 0; i < anchors.length; i++) {
    snowFlakeFrameInto(anchors[i], timeMs, animated, groundY, spec, f);
    mesh.setMatrixAt(i, scratch.matrix.makeScale(f.radius, f.radius, f.radius).setPosition(f.x, f.y, f.z));
  }
  mesh.instanceMatrix.needsUpdate = true;
}
