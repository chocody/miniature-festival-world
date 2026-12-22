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
  NEW_YEAR_GROUND_TAP,
  NEW_YEAR_LAUNCHPAD_PART,
  NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "@/config/events/newYear.fx.config";
import { EVENT_WORLDS } from "@/config/events/eventWorld.config";
import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import type { SceneTargetKind } from "@/config/gimmicks.config";
import { BLOB_SHADOW_TIER_GEOMETRY } from "@/config/look.config";
import {
  CHIMNEY_SMOKE_PUFFS_PER_TAP,
  CONFETTI_PIECES_PER_BURST,
  EFFECT_POOL_CAPS,
  FALLING_LEAVES_PER_TAP,
  FIREWORK_RISING_STARS_PER_LAUNCH,
  FIREWORK_SPARKS_PER_BURST,
  FOLIAGE_TIERS,
} from "@/config/performance.config";
import { VILLAGE_FOLIAGE_PARTS, VILLAGE_HOUSE_WINDOW_PART, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import type { WorldXZ } from "@/core/coordinates";
import { createNudgeFrame, createObjectPoolManager, type ObjectPoolManager } from "@/core/effects";
import { useDeviceStore } from "@/store/useDeviceStore";
import { createConfettiMesh, createEffectFrameScratch, disposeEffectMesh, writeConfettiInstances } from "../effects/effectMeshes";
import { SCENE_EFFECT_CLOCK, SceneEffects, type SceneEffectsHandle, type SceneEffectsTick } from "../effects/SceneEffects";
import { PropTapProxies } from "../effects/PropTapProxies";
import { hasAnyTapProxyHit } from "../effects/riverHitPick";
import { isTapClick, tapPointInParentSpace } from "../effects/tapPoint";
import { createFoliageSwayScratch } from "../foliageSway";
import { recordGimmickOn, writePineShake, type PineShakeState, type PineShakeTarget } from "../effects/villageTapEffects";
import { InstancedPart } from "../InstancedPart";
import {
  createNewYearTapProxyAssets,
  createSculptureGlowState,
  createSignLightState,
  NEW_YEAR_CONFETTI_ORIGIN,
  NEW_YEAR_FIREWORK_BASE_Y,
  NEW_YEAR_LAUNCHPAD_POINTS,
  NEW_YEAR_LAUNCHPAD_TAP_TARGETS,
  NEW_YEAR_LAUNCHPAD_TRANSFORMS,
  NEW_YEAR_SCULPTURE_TAP_TARGET,
  recordFireworkShow,
  recordNewYearFx,
  signBaseIntensity,
  startSculptureFx,
  stepSignLight,
  writeSculptureGlow,
  writeSignPool,
} from "./newYearPlazaFx";
import { beginFireworkShow, createFireworkShowState, endFireworkShow, placeStillShow, stepFireworkShow, type LaunchShowFirework } from "./newYearFireworkShow";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";
import { NEW_YEAR_VILLAGE_LAYOUT } from "./newYearVillageLayout";
import {
  NEW_YEAR_HOUSE_SMOKE_ORIGINS,
  NEW_YEAR_PINE_FOLIAGE,
  NEW_YEAR_PINE_LEAF_ANCHORS,
  NEW_YEAR_VILLAGE_TAP_TARGETS,
  NEW_YEAR_WINDOWS_PER_HOUSE,
} from "./newYearVillageTaps";

/*
 * MFW-149 (backlog story 17-24): four firework launchpads and the glowing "2027" with confetti. The firework is the pooled one of the
 * frame-less SceneEffects (MFW-114; colours cycle per launch, WCAG rate limit); the glow is the clay material's emissive driven by
 * pools.glow (SceneEffects runs with drivesLampGlow={false}); the confetti is the pooled confetti kind. No frame callback of its own:
 * the canvas's one frame loop (SkyCameraRig.onFrame) runs the tick. Taps only in WORLD_EXPLORE; the pads are drawn in every mode.
 * Every geometry, material and mesh comes from a factory and is disposed on change and unmount.
 *
 * MFW-166 (story 17-31): the village reacts like the Christmas one (MFW-114) — a house lights its windows and puffs smoke, a pine
 * shakes and drops leaves, a lamp glows, an empty-ground tap launches the New Year firework where it landed. SceneEffects now drives
 * the lamp glow from `pools`; the "2027" glow and its confetti use their own `sculpturePools`, so a lamp entry never meets the
 * sculpture entry.
 *
 * MFW-148 (story 17-23): the midnight firework show launches from the pads on the same pooled fireworks and the same tick
 * (newYearFireworkShow); while it runs, the pads and the empty ground launch nothing.
 */

/** One plaza effects frame: true = an effect still runs (the frame loop requests another frame). */
export type NewYearPlazaFxTick = () => boolean;

export interface NewYearPlazaFxHandle {
  /** Launches a firework from pad `padIndex` (0 = leftmost). Non-integer / out of range / rate-limited / during the show → false. */
  launchFromPad(padIndex: number): boolean;
  /** Lights the "2027" and rains confetti over it. Always true. */
  tapSculpture(): boolean;
  /** MFW-166: a village prop (house / tree / lamp) or the ground ("sky" at a ground point) reacts; null when nothing started. */
  tapVillage(kind: SceneTargetKind, index: number, at: WorldXZ | null): string | null;
  /** Fireworks and the village reactions (SceneEffects). */
  readonly pools: ObjectPoolManager;
  /** MFW-166: the "2027" glow and its confetti. */
  readonly sculpturePools: ObjectPoolManager;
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
  /** MFW-172: the light pools (NewYearEnvironment sets it); the last one lies in front of the lit "2027". */
  readonly lampPoolsRef?: RefObject<InstancedMesh | null>;
  /** MFW-172: the "2027" is lit (from midnight until the greeting ends). */
  readonly signLit?: boolean;
  /** MFW-148: when the midnight firework show began on the effect clock; null = no show. */
  readonly fireworkShowAtMs?: number | null;
  /** MFW-148: how far above the plaza the visitor looks (world units); the show bursts that much higher. */
  readonly getSkyLift?: () => number;
  /** MFW-166: the village pine clumps (NewYearVillage sets it); the tap shake writes it. */
  readonly pineClumpsRef?: RefObject<InstancedMesh | null>;
  readonly shadows: boolean;
  /** Tests. */
  readonly handleRef?: Ref<NewYearPlazaFxHandle>;
  /** Effect clock (ms); default SCENE_EFFECT_CLOCK (the one effect clock). */
  readonly now?: () => number;
}

const NO_MESH: RefObject<InstancedMesh | null> = { current: null };
const NO_LIFT = () => 0;

/** MFW-166: a pad or the "2027" anywhere along the ray keeps the tap (a lamp or house proxy in front of it on screen defers). */
function plazaFxDefers(event: ThreeEvent<MouseEvent>): boolean {
  if (!Array.isArray(event.intersections)) return false;
  for (const hit of event.intersections) {
    const name = hit.object.name;
    if (name.startsWith(NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix) || name === NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap) return true;
  }
  return false;
}
const GROUND_TAP_THICKNESS = NEW_YEAR_GROUND_TAP.thickness;

export function NewYearPlazaFx({
  enabled,
  tickRef,
  sectionRef,
  sculptureRef,
  lampPoolsRef = NO_MESH,
  signLit = false,
  fireworkShowAtMs = null,
  getSkyLift = NO_LIFT,
  pineClumpsRef = NO_MESH,
  shadows,
  handleRef,
  now = SCENE_EFFECT_CLOCK,
}: NewYearPlazaFxProps): JSX.Element {
  const tier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const invalidate = useThree((s) => s.invalidate);
  const pools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[tier]), [tier]);
  const sculpturePools = useMemo(() => createObjectPoolManager(EFFECT_POOL_CAPS[tier]), [tier]);
  const confettiPieces = CONFETTI_PIECES_PER_BURST[tier];
  const confetti = useMemo(
    () => createConfettiMesh(sculpturePools.confetti.capacity, confettiPieces, NEW_YEAR_CONFETTI_PALETTE),
    [sculpturePools.confetti.capacity, confettiPieces],
  );
  const swayScratch = useMemo(() => createFoliageSwayScratch(), []); // once per mount
  const shakeState = useRef<PineShakeState>({ wasShaking: false });
  const clumpPart = VILLAGE_FOLIAGE_PARTS[FOLIAGE_TIERS[tier].variant].leafClump;
  const pineTargets = useMemo<readonly PineShakeTarget[]>(
    () =>
      Object.freeze([
        Object.freeze({
          mesh: pineClumpsRef,
          instances: NEW_YEAR_PINE_FOLIAGE.clumps,
          part: clumpPart,
          shake: {
            pool: pools.nudge,
            owners: NEW_YEAR_PINE_FOLIAGE.clumpOwners,
            nowMs: 0,
            reducedMotion: false,
            frame: createNudgeFrame(),
            stretchIndex: 0,
          },
        }),
      ]),
    [pineClumpsRef, clumpPart, pools],
  );
  useEffect(() => () => disposeEffectMesh(confetti), [confetti]);
  const proxies = useMemo(() => createNewYearTapProxyAssets(), []);
  useEffect(() => () => proxies.dispose(), [proxies]);
  const scratch = useMemo(() => createEffectFrameScratch(), []); // once per mount
  const glowState = useMemo(() => createSculptureGlowState(NEW_YEAR_SCULPTURE_GLOW_LOOK), []); // once per mount
  const signLight = useMemo(() => createSignLightState(), []); // once per mount
  const effectsRef = useRef<SceneEffectsHandle | null>(null);
  const effectsTick = useRef<SceneEffectsTick | null>(null);
  const sculptureTaps = useRef(0);
  const show = useMemo(() => createFireworkShowState(), []); // once per mount
  const showOn = fireworkShowAtMs !== null;

  const launchFromPad = useCallback(
    (padIndex: number): boolean => {
      if (!Number.isInteger(padIndex) || padIndex < 0 || padIndex >= NEW_YEAR_LAUNCHPAD_POINTS.length) return false;
      if (showOn) return false; // the show has the whole pool
      const launched = effectsRef.current?.launchFirework(NEW_YEAR_LAUNCHPAD_POINTS[padIndex]) ?? false;
      if (launched) recordNewYearFx(sectionRef.current, "firework");
      return launched;
    },
    [sectionRef, showOn],
  );
  const tapSculpture = useCallback((): boolean => {
    const paletteIndex = sculptureTaps.current % NEW_YEAR_CONFETTI_PALETTE.length;
    sculptureTaps.current += 1;
    startSculptureFx(sculpturePools, now(), NEW_YEAR_SCULPTURE_GLOW_LOOK.attackMs, NEW_YEAR_CONFETTI_ORIGIN, paletteIndex);
    invalidate();
    recordNewYearFx(sectionRef.current, "sculpture");
    return true;
  }, [sculpturePools, now, invalidate, sectionRef]);
  const tapVillage = useCallback(
    (kind: SceneTargetKind, index: number, at: WorldXZ | null): string | null => {
      if (kind === "sky" && showOn) return null; // the empty ground launches fireworks too
      // Stretch index 0 always: the plaza has no river stretches.
      const gimmick = effectsRef.current?.react(kind, index, at, 0) ?? null;
      if (gimmick !== null) {
        recordGimmickOn(sectionRef.current, gimmick);
        invalidate();
      }
      return gimmick;
    },
    [sectionRef, invalidate, showOn],
  );
  const launchShowFirework = useCallback<LaunchShowFirework>(
    (at, paletteIndex, burstHeight, dueAtMs) => effectsRef.current?.launchFirework(at, paletteIndex, burstHeight, dueAtMs) ?? false,
    [],
  );

  useImperativeHandle(handleRef, () => ({ launchFromPad, tapSculpture, tapVillage, pools, sculpturePools }), [
    launchFromPad,
    tapSculpture,
    tapVillage,
    pools,
    sculpturePools,
  ]);

  // MFW-148: the show starts with an empty count (also on a tier change: new pools, another pace) and leaves nothing behind.
  useLayoutEffect(() => {
    if (!showOn) return;
    beginFireworkShow(show, pools.firework, now(), reducedMotion);
    invalidate();
    return () => {
      endFireworkShow(show, pools.firework);
      invalidate();
    };
  }, [showOn, show, reducedMotion, pools, now, invalidate]);

  useLayoutEffect(() => {
    const tick: NewYearPlazaFxTick = () => {
      let showing = false;
      if (fireworkShowAtMs !== null && reducedMotion) placeStillShow(show, getSkyLift());
      else if (fireworkShowAtMs !== null) {
        const showNow = now();
        const before = show.launches;
        showing = stepFireworkShow(show, tier, showNow - fireworkShowAtMs, showNow, getSkyLift(), launchShowFirework);
        if (show.launches !== before) recordFireworkShow(sectionRef.current, show.launches);
      }
      // All three writers run every frame (no short-circuit): each releases its own expired entries.
      const a = effectsTick.current?.() ?? false;
      const t = now();
      const fading = stepSignLight(signLight, signLit, t, reducedMotion);
      writeSignPool(lampPoolsRef.current, signLight);
      const base = signBaseIntensity(signLight.level);
      const b = writeSculptureGlow(sculptureRef.current, sculpturePools.glow, t, reducedMotion, NEW_YEAR_SCULPTURE_GLOW_LOOK, glowState, base);
      const c = writeConfettiInstances(confetti, sculpturePools.confetti, t, reducedMotion, NEW_YEAR_CONFETTI_LOOK, scratch) > 0;
      const d = writePineShake(pineTargets, t, reducedMotion, shakeState.current, swayScratch);
      return showing || a || b || c || d || fading;
    };
    tickRef.current = tick;
    invalidate(); // the sign may have changed (demand frameloop)
    return () => {
      if (tickRef.current === tick) tickRef.current = null;
    };
  }, [
    tickRef,
    sculptureRef,
    lampPoolsRef,
    signLit,
    signLight,
    fireworkShowAtMs,
    getSkyLift,
    launchShowFirework,
    show,
    tier,
    sectionRef,
    sculpturePools,
    confetti,
    now,
    reducedMotion,
    glowState,
    scratch,
    pineTargets,
    swayScratch,
    invalidate,
  ]);

  return (
    <>
      <SceneEffects
        handleRef={effectsRef}
        tickRef={effectsTick}
        pools={pools}
        reducedMotion={reducedMotion}
        now={now}
        waterSurfaceY={NEW_YEAR_PLAZA.groundY}
        lamps={NEW_YEAR_VILLAGE_LAYOUT.lamps}
        houseWindows={NEW_YEAR_VILLAGE_LAYOUT.houseWindows}
        lampHead={VILLAGE_LAMP_HEAD_PART}
        windowPart={VILLAGE_HOUSE_WINDOW_PART}
        windowsPerHouse={NEW_YEAR_WINDOWS_PER_HOUSE}
        fireworkBaseY={NEW_YEAR_FIREWORK_BASE_Y}
        fireworkSparks={FIREWORK_SPARKS_PER_BURST[tier]}
        fireworkStyle={EVENT_WORLDS.new_year.fireworkStyle}
        risingStars={FIREWORK_RISING_STARS_PER_LAUNCH[tier]}
        skyLaunchKind="firework"
        lightPreset={NEW_YEAR_LIGHT_PRESET}
        houseSmokeOrigins={NEW_YEAR_HOUSE_SMOKE_ORIGINS}
        smokePuffs={CHIMNEY_SMOKE_PUFFS_PER_TAP[tier]}
        treeLeafAnchors={NEW_YEAR_PINE_LEAF_ANCHORS}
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
      {enabled && <PropTapProxies targets={NEW_YEAR_VILLAGE_TAP_TARGETS} onPropTapped={tapVillage} defersTap={plazaFxDefers} />}
      {enabled && (
        // MFW-166: the empty plaza ground. Any proxy along the ray (pad, sign, village prop) takes the tap first; behind the sky plane
        // the sky backdrop covers the disc (that tap is the sky's, not the ground's).
        <mesh
          name={NEW_YEAR_PLAZA_FX_OBJECT_NAMES.groundTap}
          geometry={proxies.box}
          material={proxies.material}
          visible={false}
          position={[0, NEW_YEAR_PLAZA.groundY - GROUND_TAP_THICKNESS / 2, 0]}
          scale={[2 * NEW_YEAR_PLAZA.groundRadius, GROUND_TAP_THICKNESS, 2 * NEW_YEAR_PLAZA.groundRadius]}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (!isTapClick(event) || event.point.z < SKY_PLANE_Z) return;
            if (hasAnyTapProxyHit(event.intersections) || plazaFxDefers(event)) return;
            event.stopPropagation();
            tapVillage("sky", 0, tapPointInParentSpace(event));
          }}
        />
      )}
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
