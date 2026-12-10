"use client";

import { useThree, type ThreeEvent } from "@react-three/fiber";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
  type Ref,
  type RefObject,
} from "react";
import type { InstancedMesh } from "three";
import {
  NEW_YEAR_CONFETTI_LOOK,
  NEW_YEAR_CONFETTI_PALETTE,
  NEW_YEAR_LAUNCHPAD_PART,
  NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "@/config/events/newYear.fx.config";
import { EVENT_WORLDS } from "@/config/events/eventWorld.config";
import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { BLOB_SHADOW_TIER_GEOMETRY } from "@/config/look.config";
import {
  CHIMNEY_SMOKE_PUFFS_PER_TAP,
  CONFETTI_PIECES_PER_BURST,
  EFFECT_POOL_CAPS,
  FALLING_LEAVES_PER_TAP,
  FIREWORK_RISING_STARS_PER_LAUNCH,
  FIREWORK_SPARKS_PER_BURST,
} from "@/config/performance.config";
import { VILLAGE_HOUSE_WINDOW_PART, VILLAGE_HOUSE_WINDOWS, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import type { WorldVec3 } from "@/core/coordinates";
import { createObjectPoolManager, type ObjectPoolManager } from "@/core/effects";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { useDeviceStore } from "@/store/useDeviceStore";
import type { TreeLeafAnchor } from "../effects/effectAnchors";
import { createConfettiMesh, createEffectFrameScratch, disposeEffectMesh, writeConfettiInstances } from "../effects/effectMeshes";
import { SCENE_EFFECT_CLOCK, SceneEffects, type SceneEffectsHandle, type SceneEffectsTick } from "../effects/SceneEffects";
import { isTapClick } from "../effects/tapPoint";
import { InstancedPart } from "../InstancedPart";
import {
  createNewYearTapProxyAssets,
  createSculptureGlowState,
  NEW_YEAR_CONFETTI_ORIGIN,
  NEW_YEAR_FIREWORK_BASE_Y,
  NEW_YEAR_LAUNCHPAD_POINTS,
  NEW_YEAR_LAUNCHPAD_TAP_TARGETS,
  NEW_YEAR_LAUNCHPAD_TRANSFORMS,
  NEW_YEAR_SCULPTURE_TAP_TARGET,
  recordNewYearFx,
  startSculptureFx,
  writeSculptureGlow,
} from "./newYearPlazaFx";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";

/*
 * MFW-149 (backlog story 17-24): four firework launchpads and the glowing "2027" with confetti. The firework is the pooled one of the
 * frame-less SceneEffects (MFW-114; colours cycle per launch, WCAG rate limit); the glow is the clay material's emissive driven by
 * pools.glow (SceneEffects runs with drivesLampGlow={false}); the confetti is the pooled confetti kind. No frame callback of its own:
 * the canvas's one frame loop (SkyCameraRig.onFrame) runs the tick. Taps only in WORLD_EXPLORE; the pads are drawn in every mode.
 * Every geometry, material and mesh comes from a factory and is disposed on change and unmount.
 */

/** One plaza effects frame: true = an effect still runs (the frame loop requests another frame). */
export type NewYearPlazaFxTick = () => boolean;

export interface NewYearPlazaFxHandle {
  /** Launches a firework from pad `padIndex` (0 = leftmost). Non-integer / out of range / rate-limited → false. */
  launchFromPad(padIndex: number): boolean;
  /** Lights the "2027" and rains confetti over it. Always true. */
  tapSculpture(): boolean;
  readonly pools: ObjectPoolManager;
}

export interface NewYearPlazaFxProps {
  /** mode === "WORLD_EXPLORE": the tap proxies are mounted only then. */
  readonly enabled: boolean;
  /** Set here, run by the canvas's one frame callback. */
  readonly tickRef: RefObject<NewYearPlazaFxTick | null>;
  /** e2e attributes (recordNewYearFx). */
  readonly sectionRef: RefObject<HTMLElement | null>;
  /** The "2027" (NewYearEnvironment sets it). */
  readonly sculptureRef: RefObject<InstancedMesh | null>;
  readonly shadows: boolean;
  /** Tests. */
  readonly handleRef?: Ref<NewYearPlazaFxHandle>;
  /** Effect clock (ms); default SCENE_EFFECT_CLOCK (the one effect clock). */
  readonly now?: () => number;
}

const NO_TRANSFORMS: readonly InstanceTransform[] = Object.freeze([]);
const NO_ORIGINS: readonly WorldVec3[] = Object.freeze([]);
const NO_LEAF_ANCHORS: readonly TreeLeafAnchor[] = Object.freeze([]);

export function NewYearPlazaFx({
  enabled,
  tickRef,
  sectionRef,
  sculptureRef,
  shadows,
  handleRef,
  now = SCENE_EFFECT_CLOCK,
}: NewYearPlazaFxProps): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const invalidate = useThree((s) => s.invalidate);
  const pools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[tier]), [tier]);
  const confettiPieces = CONFETTI_PIECES_PER_BURST[tier];
  const confetti = useMemo(
    () => createConfettiMesh(pools.confetti.capacity, confettiPieces, NEW_YEAR_CONFETTI_PALETTE),
    [pools.confetti.capacity, confettiPieces],
  );
  useEffect(() => () => disposeEffectMesh(confetti), [confetti]);
  const proxies = useMemo(() => createNewYearTapProxyAssets(), []);
  useEffect(() => () => proxies.dispose(), [proxies]);
  const scratch = useMemo(() => createEffectFrameScratch(), []); // once per mount
  const glowState = useMemo(() => createSculptureGlowState(NEW_YEAR_SCULPTURE_GLOW_LOOK), []); // once per mount
  const effectsRef = useRef<SceneEffectsHandle | null>(null);
  const effectsTick = useRef<SceneEffectsTick | null>(null);
  const sculptureTaps = useRef(0);

  const launchFromPad = useCallback(
    (padIndex: number): boolean => {
      if (!Number.isInteger(padIndex) || padIndex < 0 || padIndex >= NEW_YEAR_LAUNCHPAD_POINTS.length) return false;
      const launched = effectsRef.current?.launchFirework(NEW_YEAR_LAUNCHPAD_POINTS[padIndex]) ?? false;
      if (launched) recordNewYearFx(sectionRef.current, "firework");
      return launched;
    },
    [sectionRef],
  );
  const tapSculpture = useCallback((): boolean => {
    const paletteIndex = sculptureTaps.current % NEW_YEAR_CONFETTI_PALETTE.length;
    sculptureTaps.current += 1;
    startSculptureFx(pools, now(), NEW_YEAR_SCULPTURE_GLOW_LOOK.attackMs, NEW_YEAR_CONFETTI_ORIGIN, paletteIndex);
    invalidate();
    recordNewYearFx(sectionRef.current, "sculpture");
    return true;
  }, [pools, now, invalidate, sectionRef]);

  useImperativeHandle(handleRef, () => ({ launchFromPad, tapSculpture, pools }), [launchFromPad, tapSculpture, pools]);

  useLayoutEffect(() => {
    const tick: NewYearPlazaFxTick = () => {
      // All three writers run every frame (no short-circuit): each releases its own expired entries.
      const a = effectsTick.current?.() ?? false;
      const t = now();
      const b = writeSculptureGlow(sculptureRef.current, pools.glow, t, reducedMotion, NEW_YEAR_SCULPTURE_GLOW_LOOK, glowState);
      const c = writeConfettiInstances(confetti, pools.confetti, t, reducedMotion, NEW_YEAR_CONFETTI_LOOK, scratch) > 0;
      return a || b || c;
    };
    tickRef.current = tick;
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [tickRef, sculptureRef, pools, confetti, now, reducedMotion, glowState, scratch]);

  return (
    <>
      <SceneEffects
        handleRef={effectsRef}
        tickRef={effectsTick}
        drivesLampGlow={false}
        pools={pools}
        reducedMotion={reducedMotion}
        now={now}
        waterSurfaceY={NEW_YEAR_PLAZA.groundY}
        lamps={NO_TRANSFORMS}
        houseWindows={NO_TRANSFORMS}
        lampHead={VILLAGE_LAMP_HEAD_PART}
        windowPart={VILLAGE_HOUSE_WINDOW_PART}
        windowsPerHouse={VILLAGE_HOUSE_WINDOWS.length}
        fireworkBaseY={NEW_YEAR_FIREWORK_BASE_Y}
        fireworkSparks={FIREWORK_SPARKS_PER_BURST[tier]}
        fireworkStyle={EVENT_WORLDS.new_year.fireworkStyle}
        risingStars={FIREWORK_RISING_STARS_PER_LAUNCH[tier]}
        skyLaunchKind="firework"
        lightPreset={NEW_YEAR_LIGHT_PRESET}
        houseSmokeOrigins={NO_ORIGINS}
        smokePuffs={CHIMNEY_SMOKE_PUFFS_PER_TAP[tier]}
        treeLeafAnchors={NO_LEAF_ANCHORS}
        leavesPerFall={FALLING_LEAVES_PER_TAP[tier]}
        lampGroundFan={BLOB_SHADOW_TIER_GEOMETRY[tier]}
      />
      <InstancedPart
        name={NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpads}
        part={NEW_YEAR_LAUNCHPAD_PART}
        transforms={NEW_YEAR_LAUNCHPAD_TRANSFORMS}
        shadows={shadows}
      />
      <primitive object={confetti.mesh} dispose={null} />
      {enabled &&
        NEW_YEAR_LAUNCHPAD_TAP_TARGETS.map((t, i) => (
          <mesh
            key={t.name}
            name={t.name}
            geometry={proxies.sphere}
            material={proxies.material}
            visible={false}
            position={[t.center.x, t.center.y, t.center.z]}
            scale={t.scale as [number, number, number]}
            onClick={(event: ThreeEvent<MouseEvent>) => {
              if (!isTapClick(event)) return;
              event.stopPropagation();
              launchFromPad(i);
            }}
          />
        ))}
      {enabled && (
        <mesh
          name={NEW_YEAR_SCULPTURE_TAP_TARGET.name}
          geometry={proxies.box}
          material={proxies.material}
          visible={false}
          position={[NEW_YEAR_SCULPTURE_TAP_TARGET.center.x, NEW_YEAR_SCULPTURE_TAP_TARGET.center.y, NEW_YEAR_SCULPTURE_TAP_TARGET.center.z]}
          scale={NEW_YEAR_SCULPTURE_TAP_TARGET.scale as [number, number, number]}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (!isTapClick(event)) return;
            event.stopPropagation();
            tapSculpture();
          }}
        />
      )}
    </>
  );
}
