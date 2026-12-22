"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, type JSX, type RefObject } from "react";
import type { SceneTargetKind } from "@/config/gimmicks.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { EVENT_WORLDS } from "@/config/events/eventWorld.config";
import { CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_PINE_PARTS } from "@/config/events/christmas.village.config";
import { BLOB_SHADOW_TIER_GEOMETRY } from "@/config/look.config";
import {
  CHIMNEY_SMOKE_PUFFS_PER_TAP,
  EFFECT_POOL_CAPS,
  FALLING_LEAVES_PER_TAP,
  FIREWORK_SPARKS_PER_BURST,
  FOLIAGE_TIERS,
} from "@/config/performance.config";
import { VILLAGE_HOUSE_WINDOW_PART, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import type { WorldXZ } from "@/core/coordinates";
import { createNudgeFrame, createObjectPoolManager } from "@/core/effects";
import type { InteractionMode } from "@/core/interaction";
import { useResolvedLightPreset } from "@/components/ui/useResolvedLightPreset";
import { CHRISTMAS_VILLAGE_LAYOUT } from "@/components/models/christmas/christmasVillageLayout";
import {
  CHRISTMAS_HOUSE_SMOKE_ORIGINS,
  CHRISTMAS_PINE_FOLIAGE,
  CHRISTMAS_PINE_LEAF_ANCHORS,
  CHRISTMAS_VILLAGE_TAP_TARGETS,
  CHRISTMAS_WINDOWS_PER_HOUSE,
  type ChristmasPineMeshRefs,
} from "@/components/models/christmas/christmasVillageTaps";
import { useDeviceStore } from "@/store/useDeviceStore";
import { PropTapProxies } from "../effects/PropTapProxies";
import { SCENE_EFFECT_CLOCK, SceneEffects, type SceneEffectsHandle, type SceneEffectsTick } from "../effects/SceneEffects";
import { createFoliageSwayScratch } from "../foliageSway";
import {
  createPlazaTapHandlers,
  recordGimmickOn,
  villageProxyDefers,
  writePineShake,
  type ChristmasPlazaTapHandlers,
  type PineShakeState,
  type PineShakeTarget,
  type PlazaTapped,
} from "./plazaTaps";

/*
 * MFW-114: village taps on the Christmas plaza. House, pine, lamp and empty-ground taps reuse the pooled reactions
 * (SCENE_TAP_REACTIONS) through SceneEffects without a river frame. No frame callback of its own: the viewport's TreeCameraRig frame
 * calls the tick (one frame loop per canvas). Creates no geometry, material or texture itself (SceneEffects and PropTapProxies own and
 * dispose theirs).
 */

/** One village frame: effects + pine shake; true = something still runs (the rig requests another frame). */
export type ChristmasVillageTick = () => boolean;

export interface ChristmasVillageTapsControl {
  /** mode === "WORLD_EXPLORE". */
  readonly enabled: boolean;
  readonly effectsRef: RefObject<SceneEffectsHandle | null>;
  /** Set by <ChristmasVillageTaps>, called by the viewport's onRigFrame. */
  readonly tickRef: RefObject<ChristmasVillageTick | null>;
  readonly pineMeshes: ChristmasPineMeshRefs;
  /** Stable. */
  readonly onTapped: PlazaTapped;
  /** Undefined unless enabled. */
  readonly plazaTaps: ChristmasPlazaTapHandlers | undefined;
}

/** The viewport's side of the village taps: refs, the stable tap handler and the plaza handlers (WORLD_EXPLORE only). */
export function useChristmasVillageTaps(
  mode: InteractionMode | null,
  sectionRef: RefObject<HTMLElement | null>,
  /** MFW-169: a tap on the tree body (stable). */
  onTreeTapped?: () => void,
): ChristmasVillageTapsControl {
  const enabled = mode === "WORLD_EXPLORE";
  const effectsRef = useRef<SceneEffectsHandle | null>(null);
  const tickRef = useRef<ChristmasVillageTick | null>(null);
  const clumpsRef = useRef<ChristmasPineMeshRefs["clumps"]["current"]>(null);
  const snowCapsRef = useRef<ChristmasPineMeshRefs["snowCaps"]["current"]>(null);
  const pineMeshes = useMemo<ChristmasPineMeshRefs>(() => ({ clumps: clumpsRef, snowCaps: snowCapsRef }), []);
  const onTapped = useCallback<PlazaTapped>(
    (kind: SceneTargetKind, index: number, at: WorldXZ | null) => {
      // Stretch index 0 always: the plaza has no river stretches.
      const gimmick = effectsRef.current?.react(kind, index, at, 0) ?? null;
      if (gimmick !== null) recordGimmickOn(sectionRef.current, gimmick);
    },
    [sectionRef],
  );
  const plazaTaps = useMemo(
    // eslint-disable-next-line react-hooks/refs -- createPlazaTapHandlers only stores the callbacks; they read the refs at click time
    () => (enabled ? createPlazaTapHandlers(onTapped, onTreeTapped) : undefined),
    [enabled, onTapped, onTreeTapped],
  );
  return useMemo(
    () => ({ enabled, effectsRef, tickRef, pineMeshes, onTapped, plazaTaps }),
    [enabled, pineMeshes, onTapped, plazaTaps],
  );
}

export interface ChristmasVillageTapsProps {
  readonly control: ChristmasVillageTapsControl;
  /** The tree base (and so the village) is mounted: proxies only then. */
  readonly baseMounted: boolean;
  /** Effect clock (ms); default SCENE_EFFECT_CLOCK. Tests inject. */
  readonly now?: () => number;
}

/** The plaza's pooled effects, pine shake and tap proxies. A Canvas child at the scene root (tap points are in scene space). */
export function ChristmasVillageTaps({ control, baseMounted, now = SCENE_EFFECT_CLOCK }: ChristmasVillageTapsProps): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const lightPreset = useResolvedLightPreset();
  const pools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[tier]), [tier]);
  const effectsTick = useRef<SceneEffectsTick | null>(null);
  const scratch = useMemo(() => createFoliageSwayScratch(), []);
  const shakeState = useRef<PineShakeState>({ wasShaking: false });
  const pine = CHRISTMAS_PINE_PARTS[FOLIAGE_TIERS[tier].variant];
  const { pineMeshes, tickRef } = control;

  const targets = useMemo<readonly PineShakeTarget[]>(() => {
    const shakeOf = (owners: PineShakeTarget["shake"]["owners"]): PineShakeTarget["shake"] => ({
      pool: pools.nudge,
      owners,
      nowMs: 0,
      reducedMotion: false,
      frame: createNudgeFrame(),
      stretchIndex: 0,
    });
    return Object.freeze([
      Object.freeze({
        mesh: pineMeshes.clumps,
        instances: CHRISTMAS_PINE_FOLIAGE.clumps,
        part: pine.clump,
        shake: shakeOf(CHRISTMAS_PINE_FOLIAGE.clumpOwners),
      }),
      Object.freeze({
        mesh: pineMeshes.snowCaps,
        instances: CHRISTMAS_PINE_FOLIAGE.snowCaps,
        part: pine.snowCap,
        shake: shakeOf(CHRISTMAS_PINE_FOLIAGE.snowCapOwners),
      }),
    ]);
  }, [pools, pineMeshes, pine]);

  useLayoutEffect(() => {
    const tick: ChristmasVillageTick = () => {
      const a = effectsTick.current?.() ?? false;
      const b = writePineShake(targets, now(), reducedMotion, shakeState.current, scratch);
      return a || b;
    };
    tickRef.current = tick;
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [tickRef, targets, now, reducedMotion, scratch]);

  return (
    <>
      <SceneEffects
        handleRef={control.effectsRef}
        tickRef={effectsTick}
        pools={pools}
        reducedMotion={reducedMotion}
        waterSurfaceY={CHRISTMAS_TREE.groundY}
        lamps={CHRISTMAS_VILLAGE_LAYOUT.lamps}
        lampHead={VILLAGE_LAMP_HEAD_PART}
        houseWindows={CHRISTMAS_VILLAGE_LAYOUT.houseWindows}
        windowsPerHouse={CHRISTMAS_WINDOWS_PER_HOUSE}
        windowPart={VILLAGE_HOUSE_WINDOW_PART}
        fireworkBaseY={CHRISTMAS_TREE.groundY}
        fireworkSparks={FIREWORK_SPARKS_PER_BURST[tier]}
        fireworkStyle={EVENT_WORLDS.christmas.fireworkStyle}
        skyLaunchKind="firework"
        lightPreset={lightPreset}
        houseSmokeOrigins={CHRISTMAS_HOUSE_SMOKE_ORIGINS}
        smokePuffs={CHIMNEY_SMOKE_PUFFS_PER_TAP[tier]}
        treeLeafAnchors={CHRISTMAS_PINE_LEAF_ANCHORS}
        leavesPerFall={FALLING_LEAVES_PER_TAP[tier]}
        leafMaterial={CHRISTMAS_TREE_LOOK.foliage}
        lampGroundFan={BLOB_SHADOW_TIER_GEOMETRY[tier]}
        now={now}
      />
      {control.enabled && baseMounted && (
        <PropTapProxies targets={CHRISTMAS_VILLAGE_TAP_TARGETS} onPropTapped={control.onTapped} defersTap={villageProxyDefers} />
      )}
    </>
  );
}
