import { IcosahedronGeometry, InstancedMesh, Matrix4, type MeshStandardMaterial } from "three";
import { FIREWORK_SPARK_GEOMETRY } from "@/config/gimmicks.config";
import type { MatteMaterialSpec } from "@/config/scene.config";
import type { ObjectPool } from "@/core/effects/objectPool";
import type { SparkleState } from "@/core/effects/objectPoolManager";
import { fireworkDirectionsInto } from "@/core/effects/reactionCurves";
import {
  createSparkleParticleFrame,
  sparkleDurationMs,
  writeSparkleParticleAt,
  type SparkleLook,
} from "@/core/effects/sparkleCurves";
import { createMatteMaterial } from "../geometry";

/*
 * MFW-108 (hang flight) / MFW-142 (story 17-17): the sparkle of a flight — one InstancedMesh per canvas and tier, sized from the pool
 * cap (invariant E: nothing is created per hang or send). The caller passes the name and a matte material spec (a lit
 * MeshStandardMaterial, no instanceColor: no new shader program); particles fade by shrinking.
 * Positions are derived per frame from the pooled slot point, never persisted (A).
 */

export interface SparkleMesh {
  readonly mesh: InstancedMesh<IcosahedronGeometry, MeshStandardMaterial>;
  readonly particlesPerBurst: number;
  /** Unit direction per particle (golden-angle spread), made once. */
  readonly directions: Float32Array;
}

const NO_RAYCAST: InstancedMesh["raycast"] = () => {};

/** Module scratch (never escapes): one particle frame and one matrix. */
const scratchFrame = createSparkleParticleFrame();
const scratchMatrix = new Matrix4();

function assertCount(n: number, what: string): void {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError(`${what} must be a positive integer, got ${n}`);
}

export function createSparkleMesh(
  burstCapacity: number,
  particlesPerBurst: number,
  name: string,
  materialSpec: MatteMaterialSpec,
): SparkleMesh {
  assertCount(burstCapacity, "sparkle burst capacity");
  assertCount(particlesPerBurst, "sparkle particles per burst");
  const geometry = new IcosahedronGeometry(FIREWORK_SPARK_GEOMETRY.radius, FIREWORK_SPARK_GEOMETRY.detail);
  const material = createMatteMaterial(materialSpec);
  const mesh = new InstancedMesh(geometry, material, burstCapacity * particlesPerBurst);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false; // instances move; the cached bounding sphere would be stale
  mesh.raycast = NO_RAYCAST;
  mesh.count = 0;
  mesh.visible = false; // no draw call while idle
  return {
    mesh,
    particlesPerBurst,
    directions: fireworkDirectionsInto(particlesPerBurst, new Float32Array(3 * particlesPerBurst)),
  };
}

/**
 * Releases bursts aged ≥ sparkleDurationMs, writes one instance per visible particle (the burst point + the particle offset, scale =
 * its size), sets count / visible / needsUpdate. Returns the number of active bursts. Allocation-free.
 */
export function writeSparkleInstances(
  target: SparkleMesh,
  pool: ObjectPool<SparkleState>,
  nowMs: number,
  reducedMotion: boolean,
  look: SparkleLook,
): number {
  const life = sparkleDurationMs(look, reducedMotion);
  const capacity = target.mesh.instanceMatrix.count;
  const d = target.directions;
  let n = 0;
  let bursts = 0;
  for (let s = 0; s < pool.capacity; s++) {
    const e = pool.entryAt(s);
    if (!e.active) continue;
    const age = nowMs - e.startedAtMs;
    if (age >= life) {
      pool.release(e);
      continue;
    }
    bursts++;
    const st = e.state;
    for (let i = 0; i < target.particlesPerBurst && n < capacity; i++) {
      const f = writeSparkleParticleAt(age, reducedMotion, look, d[3 * i], d[3 * i + 1], d[3 * i + 2], scratchFrame);
      if (f.done || f.size <= 0) continue;
      scratchMatrix.makeScale(f.size, f.size, f.size).setPosition(st.x + f.dx, st.y + f.dy, st.z + f.dz);
      target.mesh.setMatrixAt(n, scratchMatrix);
      n++;
    }
  }
  target.mesh.count = n;
  target.mesh.visible = n > 0;
  if (n > 0) target.mesh.instanceMatrix.needsUpdate = true;
  return bursts;
}

export function disposeSparkleMesh(target: SparkleMesh): void {
  target.mesh.geometry.dispose();
  target.mesh.material.dispose();
  target.mesh.dispose();
}
