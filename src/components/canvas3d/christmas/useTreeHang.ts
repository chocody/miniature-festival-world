"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Vector3, type Camera, type OrthographicCamera } from "three";
import { HANG_RAY_NEIGHBOUR_BANDS } from "@/config/events/christmas.hang.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_ID_MIN } from "@/config/world.config";
import { treeTopY } from "@/core/camera/treeRig";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { isTreeSlot, type RitualPhase, type RitualState, type TreeSlot } from "@/core/ritual/ritualStateMachine";
import { bandOfTier, isTreeTierId, treeSlotKey } from "@/core/world/growingTree";
import {
  createHangSlotPicker,
  createTreeRayTargets,
  hangAngleDeg,
  intersectTreeRay,
  occupiedTreeCoords,
  openHangBand,
  resolveHangTap,
  treeFreeSlots,
  type HangBand,
  type HangSlotPicker,
  type TreeRayHit,
  type TreeRayTargets,
} from "@/core/world/treeHang";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import type { ChristmasHangMeshHandle } from "./ChristmasHangMesh";

/*
 * MFW-107 (hang mode): hang mode of the Christmas viewport. The open band, the ghost (the free slot nearest the view centre,
 * or the hovered one on desktop), the tap → slot path and the one hang mesh per ritual phase. World points (ray hits) stay in this
 * hook: only a parametric lattice slot reaches onHang (invariant A). The ghost path allocates nothing per move or frame.
 */

const TREE = CHRISTMAS_TREE;
const M = CHRISTMAS_TREE_BAND_METRICS;

/** Module scratch (never escapes): ray origin / direction and the hit. */
const scratchOrigin = new Vector3();
const scratchDirection = new Vector3();
const scratchHit: TreeRayHit = { x: 0, y: 0, z: 0, tierId: -1 };

type GhostSource = "hover" | "centre";

interface ClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The ray through a client pixel into the scratch origin / direction; false without a measured rect. */
function pixelRay(rect: ClientRect, camera: Camera, clientX: number, clientY: number): boolean {
  if (!(rect.width > 0) || !(rect.height > 0)) return false;
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  scratchOrigin.set(ndcX, ndcY, -1).unproject(camera);
  camera.getWorldDirection(scratchDirection);
  return true;
}

/** Casts the scratch ray against the model's tier frustums into scratchHit. */
function castScratch(m: HangModel): boolean {
  return intersectTreeRay(
    m.targets,
    scratchOrigin.x,
    scratchOrigin.y,
    scratchOrigin.z,
    scratchDirection.x,
    scratchDirection.y,
    scratchDirection.z,
    scratchHit,
  );
}

const sameHang = (a: HangBand | null, b: HangBand | null) =>
  a === b || (a !== null && b !== null && a.band === b.band && a.virtual === b.virtual);

/**
 * The open band in RITUAL_RELEASE (openHangBand over the store's band count and streamed items), null in any other mode. While the
 * ritual is not IDLE the band of the release is frozen: a stream refresh mid-release neither drops it nor flips it to a virtual
 * N + 1 (the camera and the mesh stay where the ornament is hanging). MFW-108: a save the server moved to another band
 * (`savedZoneId`, an integer in [ZONE_ID_MIN, TREE.maxBands]) moves the band there — virtual when it is above the store's band count,
 * so the tree grows at once and the camera follows (a display override, never written to the store).
 */
export function useOpenHangBand(
  mode: InteractionMode | null,
  storeBandCount: number,
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
  ritualPhase: RitualPhase,
  savedZoneId: number | null = null,
): HangBand | null {
  const live = useMemo(
    () => (mode === "RITUAL_RELEASE" ? openHangBand(TREE, storeBandCount, streamed) : null),
    [mode, storeBandCount, streamed],
  );
  const [kept, setKept] = useState<HangBand | null>(null);
  const frozen = ritualPhase !== "IDLE" && kept !== null;
  const savedBand =
    savedZoneId !== null && Number.isInteger(savedZoneId) && savedZoneId >= ZONE_ID_MIN && savedZoneId <= TREE.maxBands
      ? savedZoneId
      : null;
  const moved = useMemo<HangBand | null>(
    () => (savedBand === null ? null : { band: savedBand, virtual: savedBand > storeBandCount }),
    [savedBand, storeBandCount],
  );
  // Information from earlier renders (React's documented pattern): remember the last non-null band, never mid-release.
  if (!frozen && live !== null && !sameHang(live, kept)) setKept(live);
  if (mode !== "RITUAL_RELEASE") return null;
  if (frozen && moved !== null && moved.band !== kept.band) return moved;
  if (frozen) return kept;
  if (live !== null) return sameHang(live, kept) ? kept : live;
  return null;
}

export interface UseTreeHangArgs {
  sectionRef: RefObject<HTMLElement | null>;
  mode: InteractionMode | null;
  hang: HangBand | null;
  displayBandCount: number;
  getCamera: () => OrthographicCamera | null;
  meshRef: RefObject<ChristmasHangMeshHandle | null>;
  ghostRef?: RefObject<TreeSlot | null>;
  onHang?: (slot: TreeSlot) => void;
  /** Fired on each change of "a ghost exists" (the tree's hang button waits for it). */
  onGhostReady?: (ready: boolean) => void;
}

export interface TreeHangControls {
  /** The input separator's actions: a TAP_INTERACT in RITUAL_RELEASE hangs at the tapped slot. */
  onAction(a: InteractionAction): void;
  /** The pointerup point (client px) of the gesture the separator is about to finish. */
  onPointerUpAt(clientX: number, clientY: number): void;
  /** A hovering mouse (no button): the ghost follows it. */
  onHover(clientX: number, clientY: number): void;
  onHoverEnd(): void;
  /** Reads the section rect (pointerenter / pointerdown); the only layout read. */
  measure(): void;
  /** Called by the camera rig right after each applied pose. */
  onPoseApplied(camera: Camera): void;
}

interface HangModel {
  readonly band: number;
  readonly n: number;
  readonly picker: HangSlotPicker;
  readonly occupied: ReturnType<typeof occupiedTreeCoords>;
  readonly targets: TreeRayTargets;
}

/** A tree slot whose band is drawn in a tree of `displayBandCount` bands (else the mesh could not place it). */
function inDisplayedTree(slot: TreeSlot, displayBandCount: number): boolean {
  return isTreeTierId(TREE, slot.tierId) && bandOfTier(TREE, slot.tierId) <= displayBandCount;
}

/**
 * The slot the hang mesh shows for the current phase (see the spec's per-phase table); null when there is nothing to show, or the
 * saved / landing slot is on a band the displayed tree does not have yet (e.g. the server moved it to band N + 1).
 */
export function hangMeshSlot(
  mode: InteractionMode | null,
  ritual: RitualState,
  ghost: TreeSlot | null,
  displayBandCount: number,
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): TreeSlot | null {
  const saved = ritual.saved;
  const savedSlot = saved !== null && saved.coord.mode === "CYLINDRICAL_SURFACE" ? saved.coord : null;
  if (mode === "RITUAL_RELEASE") {
    if (ritual.phase === "IDLE") return ghost;
    if (savedSlot !== null) return inDisplayedTree(savedSlot, displayBandCount) ? savedSlot : null;
    if (ritual.phase === "RELEASING" && ritual.landing !== null && isTreeSlot(ritual.landing)) {
      return inDisplayedTree(ritual.landing, displayBandCount) ? ritual.landing : null;
    }
    return null;
  }
  if (mode === "WORLD_EXPLORE" && saved !== null && savedSlot !== null) {
    if (!inDisplayedTree(savedSlot, displayBandCount)) return null;
    const zoneItems = streamed[saved.zoneId];
    if (zoneItems?.some((item) => item.id === saved.id)) return null; // the stream has it: no double
    return savedSlot;
  }
  return null;
}

/**
 * Whether the hang mesh (and its own ornament assets) is mounted at all: in RITUAL_RELEASE, and in WORLD_EXPLORE while the visitor's
 * saved ornament is shown (not yet in the stream). Every other visitor fetches no second GLB / material set.
 */
export function hangMeshWanted(
  mode: InteractionMode | null,
  ritual: RitualState,
  displayBandCount: number,
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): boolean {
  if (mode === "RITUAL_RELEASE") return true;
  return mode === "WORLD_EXPLORE" && hangMeshSlot(mode, ritual, null, displayBandCount, streamed) !== null;
}

export function useTreeHang({
  sectionRef,
  mode,
  hang,
  displayBandCount,
  getCamera,
  meshRef,
  ghostRef,
  onHang,
  onGhostReady,
}: UseTreeHangArgs): TreeHangControls {
  const streamed = useWorldStore((s) => s.streamedZoneItems);
  const ritual = useUIStore((s) => s.ritual);
  const hangBand = hang?.band ?? null;
  const bandItems = hangBand === null ? undefined : streamed[hangBand];

  const model = useMemo<HangModel | null>(() => {
    if (hangBand === null || hangBand > displayBandCount) return null;
    const bands: number[] = [];
    const lo = Math.max(ZONE_ID_MIN, hangBand - HANG_RAY_NEIGHBOUR_BANDS);
    const hi = Math.min(displayBandCount, hangBand + HANG_RAY_NEIGHBOUR_BANDS);
    for (let b = lo; b <= hi; b++) bands.push(b);
    return {
      band: hangBand,
      n: displayBandCount,
      picker: createHangSlotPicker(TREE, hangBand, treeFreeSlots(TREE, hangBand, bandItems)),
      occupied: occupiedTreeCoords(bandItems),
      targets: createTreeRayTargets(TREE, displayBandCount, bands),
    };
  }, [hangBand, bandItems, displayBandCount]);

  // Latest values for the stable callbacks (assigned in an effect, never during render; declared first so the effects below see them).
  const modelRef = useRef(model);
  const modeRef = useRef(mode);
  const onHangRef = useRef(onHang);
  const onGhostReadyRef = useRef(onGhostReady);
  useEffect(() => {
    modelRef.current = model;
    modeRef.current = mode;
    onHangRef.current = onHang;
    onGhostReadyRef.current = onGhostReady;
  }, [model, mode, onHang, onGhostReady]);
  /** Last value sent to onGhostReady (only transitions are sent). */
  const readySentRef = useRef(false);
  const sendReady = useCallback((ready: boolean) => {
    if (readySentRef.current === ready) return;
    readySentRef.current = ready;
    onGhostReadyRef.current?.(ready);
  }, []);

  /** Cached section rect (read only in measure()). */
  const rectRef = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const hoverRef = useRef({ active: false, x: 0, y: 0 });
  const tapRef = useRef({ valid: false, x: 0, y: 0 });
  const ghostSlotRef = useRef<TreeSlot | null>(null);
  const ghostSourceRef = useRef<GhostSource | null>(null);
  /** What the last ghost pick saw: a frame whose camera, N and model are unchanged is skipped. */
  const seenRef = useRef({ x: Number.NaN, y: Number.NaN, z: Number.NaN, n: -1, model: null as HangModel | null });
  /** The slot the mesh should show and the handle it was last given to. */
  const meshSlotRef = useRef<TreeSlot | null>(null);
  const shownOnRef = useRef<ChristmasHangMeshHandle | null>(null);

  const measure = useCallback(() => {
    const el = sectionRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const rect = rectRef.current;
    rect.left = r.left;
    rect.top = r.top;
    rect.width = r.width;
    rect.height = r.height;
  }, [sectionRef]);

  const showOnMesh = useCallback(
    (slot: TreeSlot | null) => {
      meshSlotRef.current = slot;
      const handle = meshRef.current;
      shownOnRef.current = handle;
      handle?.show(slot);
    },
    [meshRef],
  );

  /** Re-picks the ghost from the hover pixel (if any) or the view centre. Allocation-free. */
  const pickGhost = useCallback(
    (camera: Camera | null) => {
      const m = modelRef.current;
      if (camera === null || m === null || modeRef.current !== "RITUAL_RELEASE") return;
      if (useUIStore.getState().ritual.phase !== "IDLE") return;
      const seen = seenRef.current;
      seen.x = camera.position.x;
      seen.y = camera.position.y;
      seen.z = camera.position.z;
      seen.n = m.n;
      seen.model = m;
      const hover = hoverRef.current;
      let source: GhostSource = "centre";
      let hit = false;
      if (hover.active && pixelRay(rectRef.current, camera, hover.x, hover.y)) {
        hit = castScratch(m);
        if (hit) source = "hover";
      }
      if (!hit) {
        scratchOrigin.copy(camera.position);
        camera.getWorldDirection(scratchDirection);
        hit = castScratch(m);
      }
      if (!hit) return; // a centre miss keeps the previous ghost
      const index = m.picker.pick(hangAngleDeg(scratchHit.x, scratchHit.z), treeTopY(M, m.n) - scratchHit.y);
      if (index < 0) return;
      const slot = m.picker.slots[index];
      const el = sectionRef.current;
      if (slot !== ghostSlotRef.current) {
        ghostSlotRef.current = slot;
        if (ghostRef) ghostRef.current = slot;
        showOnMesh(slot);
        if (el) el.dataset.hangGhost = treeSlotKey(slot);
        sendReady(true);
      }
      if (source !== ghostSourceRef.current) {
        ghostSourceRef.current = source;
        if (el) el.dataset.hangGhostSource = source;
      }
    },
    [ghostRef, sectionRef, showOnMesh, sendReady],
  );

  /** No ghost: the refs, the attributes and the ready flag. */
  const clearGhost = useCallback(
    (el: HTMLElement | null) => {
      if (ghostRef) ghostRef.current = null;
      ghostSlotRef.current = null;
      ghostSourceRef.current = null;
      if (el) {
        delete el.dataset.hangGhost;
        delete el.dataset.hangGhostSource;
      }
      sendReady(false);
    },
    [ghostRef, sendReady],
  );

  // A mode, model or ritual-phase change re-picks the ghost once (unit tests run no frames; a failed save back in IDLE gets a ghost
  // without a camera move); no pick (no model, not IDLE, no hit) → no ghost. A passive effect: the canvas camera of this commit
  // exists by then.
  const ritualPhase = ritual.phase;
  useEffect(() => {
    ghostSlotRef.current = null;
    ghostSourceRef.current = null;
    if (mode === "RITUAL_RELEASE" && model !== null && ritualPhase === "IDLE") pickGhost(getCamera());
    if (ghostSlotRef.current === null) clearGhost(sectionRef.current);
  }, [mode, model, ritualPhase, getCamera, pickGhost, clearGhost, sectionRef]);

  // Exit (leaving RITUAL_RELEASE or unmount): no ghost, no ghost attributes.
  useEffect(() => {
    if (mode !== "RITUAL_RELEASE") return;
    const el = sectionRef.current;
    const hover = hoverRef.current;
    return () => {
      hover.active = false;
      clearGhost(el);
    };
  }, [mode, sectionRef, clearGhost]);

  // The hang mesh per phase: ghost → landing → saved; in WORLD_EXPLORE the own ornament until the stream has it.
  useEffect(() => {
    showOnMesh(hangMeshSlot(mode, ritual, ghostSlotRef.current, displayBandCount, streamed));
  }, [mode, ritual, displayBandCount, streamed, model, showOnMesh]);

  // The vertical travel lock (the vertical navigator card reads it): this card is the only writer.
  const locked = mode === "RITUAL_RELEASE" && hang !== null;
  useEffect(() => {
    useWorldStore.setState({ verticalTravelLocked: locked });
    return () => useWorldStore.setState({ verticalTravelLocked: false });
  }, [locked]);

  const onPoseApplied = useCallback(
    (camera: Camera) => {
      // A mesh handle that appeared (or was re-created) after the last show gets the current slot.
      if (meshRef.current !== shownOnRef.current) showOnMesh(meshSlotRef.current);
      const m = modelRef.current;
      if (m === null || modeRef.current !== "RITUAL_RELEASE") return;
      const p = camera.position;
      const seen = seenRef.current;
      if (p.x === seen.x && p.y === seen.y && p.z === seen.z && m.n === seen.n && m === seen.model) return;
      pickGhost(camera);
    },
    [meshRef, pickGhost, showOnMesh],
  );

  const onHover = useCallback(
    (clientX: number, clientY: number) => {
      const hover = hoverRef.current;
      hover.active = true;
      hover.x = clientX;
      hover.y = clientY;
      pickGhost(getCamera());
    },
    [getCamera, pickGhost],
  );

  const onHoverEnd = useCallback(() => {
    if (!hoverRef.current.active) return;
    hoverRef.current.active = false;
    pickGhost(getCamera());
  }, [getCamera, pickGhost]);

  const onPointerUpAt = useCallback((clientX: number, clientY: number) => {
    const tap = tapRef.current;
    tap.valid = true;
    tap.x = clientX;
    tap.y = clientY;
  }, []);

  const onAction = useCallback(
    (action: InteractionAction) => {
      if (action.type !== "TAP_INTERACT") return;
      const tap = tapRef.current;
      const valid = tap.valid;
      tap.valid = false;
      const m = modelRef.current;
      if (modeRef.current !== "RITUAL_RELEASE") return;
      if (useUIStore.getState().ritual.phase !== "IDLE") return;
      if (m === null) {
        // No open band yet (band N still loading or failed): say where to tap instead of ignoring the tap.
        useUIStore.getState().dispatchRitual({ type: "DROP_REJECTED", hint: "TAP_ON_TREE" });
        return;
      }
      const camera = getCamera();
      let slot: TreeSlot | null = null;
      if (valid && camera !== null && pixelRay(rectRef.current, camera, tap.x, tap.y) && castScratch(m)) {
        slot = resolveHangTap(TREE, m.n, m.band, scratchHit, m.occupied);
      }
      if (slot !== null) onHangRef.current?.(slot);
      else useUIStore.getState().dispatchRitual({ type: "DROP_REJECTED", hint: "TAP_ON_TREE" });
    },
    [getCamera],
  );

  return useMemo(
    () => ({ onAction, onPointerUpAt, onHover, onHoverEnd, measure, onPoseApplied }),
    [onAction, onPointerUpAt, onHover, onHoverEnd, measure, onPoseApplied],
  );
}
