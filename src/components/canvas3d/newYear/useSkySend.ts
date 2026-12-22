"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Vector3, type Camera, type OrthographicCamera } from "three";
import { NEW_YEAR_FLICK, SKY_SEND_DEFAULT_SPOT, SKY_SEND_TAP_TOLERANCE } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { DRAG_START_DISTANCE_PX, TAP_MAX_DURATION_MS } from "@/config/interaction.config";
import { ZONE_ID_MIN } from "@/config/world.config";
import type { InteractionMode } from "@/core/interaction";
import { classifyFlick } from "@/core/interaction/flick";
import type { RitualPhase, SkySlot } from "@/core/ritual/ritualStateMachine";
import { nearestFreeSkySlot, skySlotKey } from "@/core/world/constellationSky";
import {
  occupiedSkyCoords,
  openSkyZone,
  sendMeshGhost,
  skyDefaultSpot,
  skyFocusY,
  skyTapGhost,
  type OpenSkyZone,
  type SkyDefaultSpot,
  type SkyGhost,
} from "@/core/world/skySend";
import type { PublicCreation } from "@/services/api/creationTypes";
import { getZonePagination } from "@/services/api/zonePagination";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SKY_RIG_METRICS, newYearSendView } from "./newYearCamera";

/*
 * MFW-141 (story 17-16): send mode of the New Year viewport. In RITUAL_RELEASE the camera holds the open zone (the viewport's
 * sendView); the ghost is a free slot spread over the zone (MFW-178; the camera pans to show it), or the slot a tap picked. An upward flick
 * (classifyFlick, NEW_YEAR_FLICK) sends at the ghost; the ส่งดาว button reads the same ghost through `ghostRef`. Tap hits (world points)
 * stay in this hook: only a parametric slot reaches onSend or the ref (invariant A). The gesture is read on pointer down and up only;
 * no frame hook, and nothing is allocated per down or up (the tap path allocates once per tap, D9).
 */

type Streamed = Readonly<Record<number, readonly PublicCreation[]>>;

const SKY = NEW_YEAR_SKY;
const M = NEW_YEAR_SKY_RIG_METRICS;

const sameOpen = (a: OpenSkyZone | null, b: OpenSkyZone | null) =>
  a === b || (a !== null && b !== null && a.zone === b.zone && a.virtual === b.virtual);

export interface UseOpenSkyZoneArgs {
  readonly mode: InteractionMode | null;
  readonly sceneShown: boolean;
  /** The store's zone count as the sky shows it (null while unknown). */
  readonly zoneCount: number | null;
  readonly currentZoneId: number | null;
  readonly streamed: Streamed;
  readonly ritualPhase: RitualPhase;
  /** MFW-142: the zone the server saved the star in (null = none); a move to another zone moves the held open zone. */
  readonly savedZoneId?: number | null;
}

/**
 * The open zone in RITUAL_RELEASE (openSkyZone over the zone count and the streamed items), null in any other mode. While the ritual
 * is not IDLE the zone of the send is frozen (a stream refresh mid-send neither drops it nor flips it to a virtual N + 1). The newest
 * zone is brought into the stream when the visitor travelled away before creating (the Christmas `bringNewestBand` rule).
 */
export function useOpenSkyZone({
  mode,
  sceneShown,
  zoneCount,
  currentZoneId,
  streamed,
  ritualPhase,
  savedZoneId = null,
}: UseOpenSkyZoneArgs): OpenSkyZone | null {
  const live = useMemo(
    () => (mode === "RITUAL_RELEASE" ? openSkyZone(SKY, zoneCount, streamed) : null),
    [mode, zoneCount, streamed],
  );
  const [kept, setKept] = useState<OpenSkyZone | null>(null);
  const frozen = ritualPhase !== "IDLE" && kept !== null;
  // MFW-142: a server move to another zone (a valid saved zone) moves the held zone; a zone past the count is a virtual N + 1.
  const savedZone =
    savedZoneId !== null && Number.isInteger(savedZoneId) && savedZoneId >= ZONE_ID_MIN && savedZoneId <= SKY.maxZones ? savedZoneId : null;
  const moved = useMemo<OpenSkyZone | null>(
    () => (savedZone === null ? null : { zone: savedZone, virtual: zoneCount !== null && savedZone > zoneCount }),
    [savedZone, zoneCount],
  );
  // Information from earlier renders (React's documented pattern): remember the last non-null zone, never mid-send.
  if (!frozen && live !== null && !sameOpen(live, kept)) setKept(live);

  const bringNewest =
    sceneShown &&
    mode === "RITUAL_RELEASE" &&
    ritualPhase === "IDLE" &&
    zoneCount !== null &&
    currentZoneId !== null &&
    currentZoneId !== zoneCount &&
    streamed[zoneCount] === undefined;
  useEffect(() => {
    if (bringNewest && zoneCount !== null) getZonePagination().setCurrentStretch(zoneCount);
  }, [bringNewest, zoneCount]);

  if (mode !== "RITUAL_RELEASE") return null;
  if (frozen && moved !== null && moved.zone !== kept.zone) return moved;
  if (frozen) return kept;
  if (live !== null) return sameOpen(live, kept) ? kept : live;
  return null;
}

export interface UseSkySendArgs {
  sectionRef: RefObject<HTMLElement | null>;
  mode: InteractionMode | null;
  open: OpenSkyZone | null;
  /** Zones the sky draws (the viewport's view.zoneCount, a virtual N + 1 included). */
  displayZoneCount: number;
  getCamera: () => OrthographicCamera | null;
  /** The held camera's pan x (world units). */
  getPanX: () => number;
  /** MFW-178, stable: pans the camera to show the default spot. */
  panTo: (panX: number) => void;
  /** Written with the ghost slot (null when there is none); read by the ส่งดาว button. */
  ghostRef?: RefObject<SkySlot | null>;
  /** An upward flick at the ghost: only the parametric slot leaves the 3D layer (A). */
  onSend?: (slot: SkySlot) => void;
  /** Fired on each change of "a ghost exists". */
  onGhostReady?: (ready: boolean) => void;
}

export interface SkySendControls {
  /** The ghost in RITUAL_RELEASE + IDLE; null otherwise. */
  readonly ghost: SkyGhost | null;
  /** The slot the send ghost mesh shows (sendMeshGhost). */
  readonly meshGhost: SkyGhost | null;
  pointerDown(id: number, x: number, y: number, t: number): void;
  pointerUp(id: number, x: number, y: number, t: number): void;
  pointerCancel(id: number): void;
}

interface ClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Module scratch (never escapes): the unprojected ray origin and the view direction. */
const scratchOrigin = new Vector3();
const scratchDirection = new Vector3();

/**
 * The point where the ray through client pixel (x, y) meets the plane z = planeZ, written into `out`. False for a zero rect or a
 * view direction parallel to the plane. Allocates nothing.
 */
export function skyPlaneHitInto(
  camera: Camera,
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
  planeZ: number,
  out: { x: number; y: number; z: number },
): boolean {
  if (!(rect.width > 0) || !(rect.height > 0)) return false;
  // getWorldDirection refreshes the world matrix first, so the unproject below sees the current pose.
  camera.getWorldDirection(scratchDirection);
  if (Math.abs(scratchDirection.z) < Number.EPSILON) return false;
  const ndcX = ((x - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((y - rect.top) / rect.height) * 2 + 1;
  scratchOrigin.set(ndcX, ndcY, -1).unproject(camera);
  const s = (planeZ - scratchOrigin.z) / scratchDirection.z;
  out.x = scratchOrigin.x + s * scratchDirection.x;
  out.y = scratchOrigin.y + s * scratchDirection.y;
  out.z = planeZ;
  return true;
}

interface GestureState {
  id: number;
  x: number;
  y: number;
  t: number;
  count: number;
  cancelled: boolean;
}

interface MutableFlickSample {
  x: number;
  y: number;
  timeMs: number;
}

const NO_OCC: readonly SkySlot[] = Object.freeze([]);

function isFreeSlot(slot: SkySlot, occ: readonly SkySlot[]): boolean {
  const nearest = nearestFreeSkySlot(SKY, slot, occ);
  return nearest !== null && skySlotKey(nearest) === skySlotKey(slot);
}

export function useSkySend({
  sectionRef,
  mode,
  open,
  displayZoneCount,
  getCamera,
  getPanX,
  panTo,
  ghostRef,
  onSend,
  onGhostReady,
}: UseSkySendArgs): SkySendControls {
  const streamed = useWorldStore((s) => s.streamedZoneItems);
  const ritual = useUIStore((s) => s.ritual);
  const shownOpen = open !== null && open.zone <= displayZoneCount ? open : null;
  const openItems = shownOpen === null || shownOpen.virtual ? undefined : streamed[shownOpen.zone];
  const occ = useMemo(
    () => (shownOpen === null || shownOpen.virtual ? NO_OCC : occupiedSkyCoords(shownOpen.zone, openItems)),
    [shownOpen, openItems],
  );
  const idle = mode === "RITUAL_RELEASE" && ritual.phase === "IDLE";
  // MFW-178: the default spot. It stays while its slot is free, so the ghost never jumps while the visitor looks at it. The stage fills the
  // window, whose size is known before the canvas measures itself.
  const [roll] = useState(Math.random);
  const [kept, setKept] = useState<SkyDefaultSpot | null>(null);
  const spot = useMemo(() => {
    if (shownOpen === null) return null;
    if (!idle || (kept !== null && kept.ghost.zone === shownOpen.zone && isFreeSlot(kept.ghost.slot, occ))) return kept;
    const size = { width: window.innerWidth, height: window.innerHeight };
    const view = newYearSendView(size, getPanX(), skyFocusY(M, displayZoneCount, shownOpen.zone));
    return skyDefaultSpot(SKY, shownOpen, displayZoneCount, view, occ, roll, SKY_SEND_DEFAULT_SPOT);
  }, [shownOpen, idle, kept, occ, displayZoneCount, getPanX, roll]);
  // Information from earlier renders (React's documented pattern).
  if (spot !== null && spot !== kept) setKept(spot);

  const [tapped, setTapped] = useState<SkyGhost | null>(null);
  // A new mode forgets the tapped slot (information from earlier renders, React's documented pattern).
  const [tappedMode, setTappedMode] = useState(mode);
  if (tappedMode !== mode) {
    setTappedMode(mode);
    setTapped(null);
  }

  const tappedFree = useMemo(
    () => tapped !== null && shownOpen !== null && tapped.zone === shownOpen.zone && isFreeSlot(tapped.slot, occ),
    [tapped, shownOpen, occ],
  );
  const showSpot = idle && !tappedFree ? spot : null;
  const ghost = idle ? (tappedFree ? tapped : (spot?.ghost ?? null)) : null;
  useEffect(() => {
    if (showSpot !== null) panTo(showSpot.panX);
  }, [showSpot, panTo]);
  const openZone = shownOpen?.zone ?? null;
  const meshGhost = useMemo(
    () => sendMeshGhost(mode, ritual, ghost, openZone, displayZoneCount, streamed),
    [mode, ritual, ghost, openZone, displayZoneCount, streamed],
  );

  // Latest values for the stable callbacks (assigned in an effect, never during render; declared first).
  const modeRef = useRef(mode);
  const ghostNowRef = useRef(ghost);
  const openRef = useRef(shownOpen);
  const occRef = useRef(occ);
  const displayZoneCountRef = useRef(displayZoneCount);
  const onSendRef = useRef(onSend);
  const onGhostReadyRef = useRef(onGhostReady);
  useEffect(() => {
    modeRef.current = mode;
    ghostNowRef.current = ghost;
    openRef.current = shownOpen;
    occRef.current = occ;
    displayZoneCountRef.current = displayZoneCount;
    onSendRef.current = onSend;
    onGhostReadyRef.current = onGhostReady;
  }, [mode, ghost, shownOpen, occ, displayZoneCount, onSend, onGhostReady]);

  /** Last value sent to onGhostReady (only transitions are sent). */
  const readySentRef = useRef(false);
  const sendReady = useCallback((ready: boolean) => {
    if (readySentRef.current === ready) return;
    readySentRef.current = ready;
    onGhostReadyRef.current?.(ready);
  }, []);

  // The button's ghost ref and the ready flag follow the ghost.
  useEffect(() => {
    if (ghostRef) ghostRef.current = ghost?.slot ?? null;
    sendReady(ghost !== null);
  }, [ghost, ghostRef, sendReady]);

  const gestureRef = useRef<GestureState>({ id: -1, x: 0, y: 0, t: 0, count: 0, cancelled: false });
  const rectRef = useRef<ClientRect>({ left: 0, top: 0, width: 0, height: 0 });
  const startRef = useRef<MutableFlickSample>({ x: 0, y: 0, timeMs: 0 });
  const endRef = useRef<MutableFlickSample>({ x: 0, y: 0, timeMs: 0 });
  const hitRef = useRef({ x: 0, y: 0, z: 0 });

  // Exit (leaving RITUAL_RELEASE or unmount): no ghost, not ready, no gesture in flight.
  useEffect(() => {
    if (mode !== "RITUAL_RELEASE") return;
    const gesture = gestureRef.current;
    return () => {
      if (ghostRef) ghostRef.current = null;
      sendReady(false);
      gesture.count = 0;
      gesture.cancelled = false;
    };
  }, [mode, ghostRef, sendReady]);

  const tapAt = useCallback(
    (x: number, y: number) => {
      const o = openRef.current;
      const camera = getCamera();
      const hit = hitRef.current;
      const g =
        o !== null && camera !== null && skyPlaneHitInto(camera, rectRef.current, x, y, SKY.planeZ, hit)
          ? skyTapGhost(SKY, hit, o, displayZoneCountRef.current, occRef.current, SKY_SEND_TAP_TOLERANCE)
          : null;
      if (g === null) useUIStore.getState().dispatchRitual({ type: "DROP_REJECTED", hint: "FLICK_TO_SKY" });
      else setTapped(g);
    },
    [getCamera],
  );

  const pointerDown = useCallback(
    (id: number, x: number, y: number, t: number) => {
      if (modeRef.current !== "RITUAL_RELEASE") return;
      const g = gestureRef.current;
      g.count += 1;
      if (g.count > 1) {
        g.cancelled = true;
        return;
      }
      g.id = id;
      g.x = x;
      g.y = y;
      g.t = t;
      g.cancelled = false;
      const el = sectionRef.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const rect = rectRef.current;
        rect.left = r.left;
        rect.top = r.top;
        rect.width = r.width;
        rect.height = r.height;
      }
    },
    [sectionRef],
  );

  const pointerUp = useCallback(
    (id: number, x: number, y: number, t: number) => {
      if (modeRef.current !== "RITUAL_RELEASE") return;
      const g = gestureRef.current;
      if (g.count === 0) return;
      if (id === g.id && !g.cancelled) {
        const dur = t - g.t;
        const dist = Math.hypot(x - g.x, y - g.y);
        let verdict: string;
        if (dur >= 0 && dur <= TAP_MAX_DURATION_MS && dist < DRAG_START_DISTANCE_PX) {
          verdict = "TAP";
        } else {
          const start = startRef.current;
          start.x = g.x;
          start.y = g.y;
          start.timeMs = g.t;
          const end = endRef.current;
          end.x = x;
          end.y = y;
          end.timeMs = t;
          verdict = classifyFlick(start, end, NEW_YEAR_FLICK);
        }
        const el = sectionRef.current;
        if (el) el.dataset.sendGesture = verdict; // e2e hook (direct DOM write)
        const isIdle = useUIStore.getState().ritual.phase === "IDLE";
        if (verdict === "TAP" && isIdle) {
          tapAt(x, y);
        } else if (verdict === "FLICK_UP" && isIdle) {
          const ghostNow = ghostNowRef.current;
          if (ghostNow !== null) onSendRef.current?.(ghostNow.slot);
        }
      }
      g.count -= 1;
      if (g.count <= 0) {
        g.count = 0;
        g.cancelled = false;
      }
    },
    [sectionRef, tapAt],
  );

  // A cancelled pointer only leaves the gesture (any pointer: a second one already cancelled the send).
  const pointerCancel = useCallback(() => {
    if (modeRef.current !== "RITUAL_RELEASE") return;
    const g = gestureRef.current;
    if (g.count === 0) return;
    g.count -= 1;
    if (g.count <= 0) {
      g.count = 0;
      g.cancelled = false;
    }
  }, []);

  return useMemo(
    () => ({ ghost, meshGhost, pointerDown, pointerUp, pointerCancel }),
    [ghost, meshGhost, pointerDown, pointerUp, pointerCancel],
  );
}
