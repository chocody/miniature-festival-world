import { InstancedMesh, Object3D } from "three";
import type { SceneTargetKind } from "@/config/gimmicks.config";
import { ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import type { WorldXZ } from "@/core/coordinates";
import { hasAnyTapProxyHit } from "../effects/riverHitPick";
import { isTapClick, tapPointInParentSpace, type TapClickLike } from "../effects/tapPoint";
import { christmasOrnamentBatchName, ORNAMENT_IDS_USERDATA_KEY } from "./christmasOrnamentBatches";
import { resolveOrnamentTap, type Vec3Like } from "./ornamentInspect";

/*
 * MFW-114: the plaza's tap plumbing. The handlers allocate nothing per call; the tap point stays in the 3D layer and is
 * never persisted or sent (invariant A).
 */

/** A plaza tap resolved to a reaction target: kind + layout index; `at` = the ground point in scene space (null for props). */
export type PlazaTapped = (kind: SceneTargetKind, index: number, at: WorldXZ | null) => void;

/** The R3F click fields the plaza handlers read (ThreeEvent<MouseEvent> fits). */
export interface PlazaClickEvent extends TapClickLike {
  readonly intersections?: unknown;
  readonly distance?: unknown;
  readonly ray?: { readonly direction: Vec3Like };
  stopPropagation(): void;
}

export interface ChristmasPlazaTapHandlers {
  /** The snow ground: an empty-ground tap launches the sky choice (firework / sky lantern) at the tap point. */
  readonly onGroundClick: (e: PlazaClickEvent) => void;
  /**
   * Trunk, skirt, crown and star: a tap stops here, so the ground and the proxies behind the tree never get it, and starts the light
   * wave (MFW-169). An ornament facing the camera further along the ray keeps the tap.
   */
  readonly onTreeBodyClick: (e: PlazaClickEvent) => void;
}

/**
 * Stable handlers for one `onTapped`. A drag never reacts; the ground defers to any tap proxy further along the ray.
 * `onTreeTapped`: a tap on the tree body that no ornament takes (MFW-169).
 */
export function createPlazaTapHandlers(onTapped: PlazaTapped, onTreeTapped?: () => void): ChristmasPlazaTapHandlers {
  return Object.freeze({
    onGroundClick(e: PlazaClickEvent): void {
      if (!isTapClick(e) || hasAnyTapProxyHit(e.intersections)) return;
      e.stopPropagation();
      onTapped("sky", 0, tapPointInParentSpace(e));
    },
    onTreeBodyClick(e: PlazaClickEvent): void {
      if (!isTapClick(e) || ornamentBehindTakesTap(e)) return;
      e.stopPropagation();
      onTreeTapped?.();
    },
  });
}

const ORNAMENT_BATCH_NAMES: ReadonlySet<string> = new Set(ORNAMENT_DESIGN_IDS.map((d) => christmasOrnamentBatchName(d)));

/**
 * True when an ornament batch is hit further along the ray than this proxy hit (`event.distance`): the ornament behind the proxy keeps
 * the tap (MFW-112 inspect never regresses). Non-array intersections or a non-finite distance → false.
 */
export function villageProxyDefers(event: { readonly distance?: unknown; readonly intersections?: unknown }): boolean {
  const own = event.distance;
  if (typeof own !== "number" || !Array.isArray(event.intersections)) return false;
  for (const entry of event.intersections as ReadonlyArray<{ object?: unknown; distance?: unknown } | null>) {
    const o = entry?.object;
    const d = entry?.distance;
    if (o instanceof Object3D && ORNAMENT_BATCH_NAMES.has(o.name) && typeof d === "number" && d > own) return true;
  }
  return false;
}

/**
 * MFW-169: true when an ornament further along the ray will take this tap itself: the same facing test as its own handler, so a
 * far-side ornament never lets the tap through to the ground behind the tree.
 */
function ornamentBehindTakesTap(e: PlazaClickEvent): boolean {
  if (typeof e.distance !== "number" || !e.ray || !Array.isArray(e.intersections)) return false;
  for (const hit of e.intersections as ReadonlyArray<{ object?: unknown; distance?: unknown; instanceId?: unknown } | null>) {
    const o = hit?.object;
    if (!(o instanceof InstancedMesh) || !ORNAMENT_BATCH_NAMES.has(o.name)) continue;
    if (typeof hit?.distance !== "number" || hit.distance <= e.distance) continue;
    const ids = o.userData[ORNAMENT_IDS_USERDATA_KEY] as readonly string[] | undefined;
    if (ids && resolveOrnamentTap(ids, o.instanceMatrix.array, hit.instanceId, e.ray.direction) !== null) return true;
  }
  return false;
}

// MFW-166: the gimmick recorder and the pine shake moved to ../effects/villageTapEffects (the New Year village reuses them).
export { recordGimmickOn, writePineShake, type PineShakeState, type PineShakeTarget } from "../effects/villageTapEffects";
