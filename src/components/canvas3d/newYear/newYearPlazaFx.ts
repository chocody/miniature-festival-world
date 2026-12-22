import { BoxGeometry, Color, Matrix4, MeshStandardMaterial, type BufferGeometry, type InstancedMesh, type Material } from "three";
import {
  NEW_YEAR_LAUNCHPADS,
  NEW_YEAR_SCULPTURE_GLOW_INDEX,
  type NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "@/config/events/newYear.fx.config";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_LAMP_POOL, NEW_YEAR_SIGN_LIGHT } from "@/config/events/newYear.night.config";
import { NEW_YEAR_SCULPTURE, NEW_YEAR_SCULPTURE_SIGN, NEW_YEAR_SCULPTURE_TEXT_HEIGHT, sculptureSignPoint } from "@/config/events/newYear.scene.config";
import { NO_BOUNCE } from "@/config/gimmicks.config";
import type { WorldVec3, WorldXZ } from "@/core/coordinates";
import {
  createLampGlowFrame,
  retriggerGlow,
  writeLampGlowFrameAt,
  type LampGlowFrame,
  type LampGlowState,
  type ObjectPool,
  type ObjectPoolManager,
} from "@/core/effects";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { ringPlacementTransform } from "@/core/world/ringVillage";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import { propTapProxyRadius } from "../effects/propTapTargets";
import { createTapProxy } from "../effects/riverTapProxy";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";

/*
 * MFW-149 (backlog story 17-24): the plaza effect helpers — the launchpad transforms and tap targets, the sculpture glow writer (the clay
 * material's emissive, driven by pools.glow) and the sculpture tap. Every position here is derived at module load from the config,
 * render-time only and never persisted (invariant A).
 */

const P = NEW_YEAR_LAUNCHPADS;
const S = NEW_YEAR_SCULPTURE;
const GROUND_Y = NEW_YEAR_PLAZA.groundY;

/** One pad base per angle (ringVillage rule: 0° = +Z, toward the camera). */
export const NEW_YEAR_LAUNCHPAD_TRANSFORMS: readonly InstanceTransform[] = Object.freeze(
  P.anglesDeg.map((angleDeg) => ringPlacementTransform({ angleDeg, radius: P.radius, scale: 1 }, GROUND_Y, "OUT")),
);

/** The pads' launch points on the plaza (x, z). Story 17-23 reuses them. */
export const NEW_YEAR_LAUNCHPAD_POINTS: readonly WorldXZ[] = Object.freeze(
  NEW_YEAR_LAUNCHPAD_TRANSFORMS.map((t) => Object.freeze({ x: t.position.x, z: t.position.z })),
);

/** A firework leaves from the pad's top. */
export const NEW_YEAR_FIREWORK_BASE_Y = GROUND_Y + P.padHeight;

/** One invisible tap proxy: a unit sphere (pads) or a unit box (the sculpture) at `center`, scaled per axis. */
export interface NewYearTapTarget {
  readonly name: string;
  readonly center: WorldVec3;
  readonly scale: readonly [number, number, number];
}

const PAD_PROXY_RADIUS = propTapProxyRadius(P.padRadius);

/** One sphere proxy per pad whose inradius covers a ≥ MIN_TOUCH_TARGET_PX disc (propTapProxyRadius). */
export const NEW_YEAR_LAUNCHPAD_TAP_TARGETS: readonly NewYearTapTarget[] = Object.freeze(
  NEW_YEAR_LAUNCHPAD_POINTS.map((p, i) =>
    Object.freeze({
      name: `${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}${i}`,
      center: Object.freeze({ x: p.x, y: GROUND_Y + P.padHeight / 2, z: p.z }),
      scale: Object.freeze([PAD_PROXY_RADIUS, PAD_PROXY_RADIUS, PAD_PROXY_RADIUS] as const),
    }),
  ),
);

const SIGN_SCALE = NEW_YEAR_SCULPTURE_SIGN.scale;
const SIGN_H = S.plinth.height + NEW_YEAR_SCULPTURE_TEXT_HEIGHT;

/** The "2027" sign and its plinth (MFW-165): a unit box scaled to the scaled plinth width, plinth + text height and plinth depth. */
export const NEW_YEAR_SCULPTURE_TAP_TARGET: NewYearTapTarget = Object.freeze({
  name: NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap,
  center: Object.freeze(sculptureSignPoint({ x: 0, y: GROUND_Y + SIGN_H / 2, z: 0 })),
  scale: Object.freeze([
    SIGN_SCALE * (segmentTextWidth(S.text, S) + 2 * S.plinth.margin),
    SIGN_SCALE * SIGN_H,
    SIGN_SCALE * Math.max(S.plinth.depth, S.depth),
  ] as const),
});

/** The confetti bursts from the top of the "2027". */
export const NEW_YEAR_CONFETTI_ORIGIN: WorldVec3 = Object.freeze(sculptureSignPoint({ x: 0, y: GROUND_Y + SIGN_H, z: 0 }));

/** The proxies' shared geometries and material (never drawn: visible={false}, raycast only). */
export interface NewYearTapProxyAssets {
  readonly sphere: BufferGeometry;
  readonly box: BufferGeometry;
  readonly material: Material;
  dispose(): void;
}

export function createNewYearTapProxyAssets(): NewYearTapProxyAssets {
  const proxy = createTapProxy(1);
  const box = new BoxGeometry(1, 1, 1);
  return {
    sphere: proxy.geometry,
    box,
    material: proxy.material,
    dispose() {
      proxy.dispose();
      box.dispose();
    },
  };
}

/** The glow writer's state: the emissive colour, a frame scratch and the last written material / intensity (no redundant writes). */
export interface SculptureGlowState {
  readonly color: Color;
  readonly frame: LampGlowFrame;
  lastMaterial: MeshStandardMaterial | null;
  lastIntensity: number;
}

export function createSculptureGlowState(look: Pick<typeof NEW_YEAR_SCULPTURE_GLOW_LOOK, "color">): SculptureGlowState {
  return { color: new Color(look.color), frame: createLampGlowFrame(), lastMaterial: null, lastIntensity: 0 };
}

/**
 * The sculpture glow from its pools.glow entry (lampIndex NEW_YEAR_SCULPTURE_GLOW_INDEX): an entry past look.durationMs is released;
 * intensity = 0 without an entry, look.peakIntensity under reduced motion (static), else the writeLampGlowFrameAt curve. Written as
 * the clay material's emissive only when the intensity or the material changed (a material first seen at intensity 0 is left as it
 * is). A null mesh writes nothing. Returns true while the entry stays active. Allocation-free.
 * MFW-172: `baseIntensity` is the sign's own light (stepSignLight), under the tap glow.
 */
export function writeSculptureGlow(
  mesh: InstancedMesh | null,
  pool: ObjectPool<LampGlowState>,
  nowMs: number,
  reducedMotion: boolean,
  look: typeof NEW_YEAR_SCULPTURE_GLOW_LOOK,
  state: SculptureGlowState,
  baseIntensity = 0,
): boolean {
  let active = false;
  let intensity = 0;
  for (let s = 0; s < pool.capacity; s++) {
    const e = pool.entryAt(s);
    if (!e.active || e.state.lampIndex !== NEW_YEAR_SCULPTURE_GLOW_INDEX) continue;
    const age = nowMs - e.startedAtMs;
    if (age >= look.durationMs) {
      pool.release(e);
      continue;
    }
    active = true;
    intensity = reducedMotion ? look.peakIntensity : writeLampGlowFrameAt(age, false, state.frame, look, NO_BOUNCE).intensity;
    break;
  }
  intensity += baseIntensity;
  const material = mesh === null ? null : mesh.material;
  if (material instanceof MeshStandardMaterial) {
    const fresh = material !== state.lastMaterial;
    if (fresh || intensity !== state.lastIntensity) {
      if (!(fresh && intensity === 0)) {
        material.emissive.copy(state.color);
        material.emissiveIntensity = intensity;
      }
      state.lastMaterial = material;
      state.lastIntensity = intensity;
    }
  }
  return active;
}

/** MFW-172: the light of the "2027" sign, 0 (dim, before midnight) to 1 (lit, from midnight until the greeting ends). */
export interface SignLightState {
  level: number;
  /** Null until the first step: a sign first seen lit is lit at once. */
  lit: boolean | null;
  fromLevel: number;
  sinceMs: number;
  /** The pool mesh and level writeSignPool last wrote. */
  pools: InstancedMesh | null;
  poolLevel: number;
}

export function createSignLightState(): SignLightState {
  return { level: 0, lit: null, fromLevel: 0, sinceMs: 0, pools: null, poolLevel: 0 };
}

/**
 * Moves the sign's light toward `lit` over NEW_YEAR_SIGN_LIGHT.fadeMs (at once on the first step and under reduced motion). Returns
 * true while it is still fading. Allocation-free.
 */
export function stepSignLight(state: SignLightState, lit: boolean, nowMs: number, reducedMotion: boolean): boolean {
  const target = lit ? 1 : 0;
  if (state.lit !== lit) {
    state.fromLevel = state.lit === null ? target : state.level;
    state.sinceMs = nowMs;
    state.lit = lit;
  }
  const t = reducedMotion ? 1 : Math.min(1, Math.max(0, (nowMs - state.sinceMs) / NEW_YEAR_SIGN_LIGHT.fadeMs));
  state.level = state.fromLevel + (target - state.fromLevel) * t;
  if (t === 1) state.fromLevel = target;
  return state.level !== target;
}

/** Emissive intensity of the resting sign at a light level. */
export function signBaseIntensity(level: number): number {
  return NEW_YEAR_SIGN_LIGHT.dimIntensity + (NEW_YEAR_SIGN_LIGHT.litIntensity - NEW_YEAR_SIGN_LIGHT.dimIntensity) * level;
}

const SCRATCH_POOL_MATRIX = new Matrix4();
const SIGN_POOL = NEW_YEAR_LAMP_POOL.sign;

/** The gold light on the ground in front of the sign: the last instance of the light pools, growing with the level, not drawn at 0. */
export function writeSignPool(pools: InstancedMesh | null, state: SignLightState): void {
  if (pools === null || (pools === state.pools && state.level === state.poolLevel)) return;
  const index = pools.instanceMatrix.count - 1;
  state.pools = pools;
  state.poolLevel = state.level;
  pools.count = state.level > 0 ? index + 1 : index;
  if (state.level === 0) return;
  SCRATCH_POOL_MATRIX.makeScale(SIGN_POOL.radiusX * state.level, 1, SIGN_POOL.radiusZ * state.level).setPosition(
    NEW_YEAR_SCULPTURE_SIGN.x,
    GROUND_Y + NEW_YEAR_LAMP_POOL.liftY,
    NEW_YEAR_SCULPTURE_SIGN.z + SIGN_POOL.offsetZ,
  );
  pools.setMatrixAt(index, SCRATCH_POOL_MATRIX);
  pools.instanceMatrix.needsUpdate = true;
}

/**
 * A sculpture tap: the glow entry is re-triggered when it is lit (retriggerGlow never dips, WCAG three-flash rule), else acquired; then a
 * confetti burst starts at `origin` (a full pool recycles the oldest burst). Allocation-free.
 */
export function startSculptureFx(
  pools: Pick<ObjectPoolManager, "glow" | "confetti">,
  nowMs: number,
  attackMs: number,
  origin: WorldVec3,
  paletteIndex: number,
): void {
  let lit = false;
  for (let s = 0; s < pools.glow.capacity && !lit; s++) {
    const e = pools.glow.entryAt(s);
    if (e.active && e.state.lampIndex === NEW_YEAR_SCULPTURE_GLOW_INDEX) {
      retriggerGlow(e, nowMs, attackMs);
      lit = true;
    }
  }
  if (!lit) {
    const g = pools.glow.acquire(nowMs);
    g.state.lampIndex = NEW_YEAR_SCULPTURE_GLOW_INDEX;
    g.state.stretchIndex = 0;
  }
  const c = pools.confetti.acquire(nowMs);
  c.state.x = origin.x;
  c.state.y = origin.y;
  c.state.z = origin.z;
  c.state.paletteIndex = paletteIndex;
}

export type NewYearFxKind = "firework" | "sculpture";

/** e2e hook (direct DOM write): data-new-year-fx = the last effect, data-new-year-fx-count = previous + 1. Null does nothing. */
export function recordNewYearFx(el: HTMLElement | null, kind: NewYearFxKind): void {
  if (el === null) return;
  const prev = Number(el.dataset.newYearFxCount);
  el.dataset.newYearFx = kind;
  el.dataset.newYearFxCount = String(Number.isFinite(prev) && el.dataset.newYearFxCount !== undefined ? prev + 1 : 1);
}

/** MFW-148 e2e hook (direct DOM write): how many fireworks the midnight show has launched on this page. Null does nothing. */
export function recordFireworkShow(el: HTMLElement | null, launches: number): void {
  if (el !== null) el.dataset.fireworkShowLaunches = String(launches);
}
