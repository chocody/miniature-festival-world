import type { SparkleLook } from "@/core/effects/sparkleCurves";
import type { HangMotionConfig } from "@/core/effects/treeHangMotion";

/*
 * MFW-107 (backlog 16.21): hang mode. Three-free. The MFW-107 values are technical (no product number).
 * MFW-108 (backlog 16.22): the hang flight, swing, server move and arrival sparkle feel values (CHRISTMAS_HANG_MOTION,
 * CHRISTMAS_HANG_SPARKLE_LOOK) are DRAFT (MFW-108 loop decision, not yet reviewed by the owner; spec silent).
 */

/** Technical: surface slack (world units) of an analytic ray hit before worldToCylindricalCoord rejects it (MFW-94 note). */
export const HANG_HIT_TOLERANCE = 1e-6;

/** Technical: hang rays test the open band ± this many bands (a tap or the view centre can land on a neighbour band). */
export const HANG_RAY_NEIGHBOUR_BANDS = 1;

/** Object name of the one-instance hang mesh (ghost → landing → own ornament). */
export const CHRISTMAS_HANG_MESH_NAME = "christmas-hang-ornament";

/** userData key on the hang mesh: treeSlotKey of the slot it shows (absent / empty when hidden). */
export const HANG_SLOT_USERDATA_KEY = "hangSlot";

/**
 * Technical: how long the tree's hang button waits in RITUAL_RELEASE for the scene's first ghost (scene chunk, band-N stream, first
 * pick) before it falls back to the event's default release (the server places the ornament). A zone load error falls back at once.
 * Only a recovery bound, not a product number: the ghost normally exists well before it.
 */
export const HANG_GHOST_WAIT_MS = 10_000;

/**
 * MFW-108: the hang motion. flight: the ornament flies in from `outward` along the slot's outward normal and `lift` below (an ease-out
 * over durationMs); move: a server move eases from the landing to the final slot with a `hopHeight` hop; swing: a decaying swing about
 * the outward normal (amplitudeRad · e^(−t/decayMs) · sin(2πt/periodMs)) for durationMs. DRAFT (MFW-108 loop decision, not yet
 * reviewed by the owner).
 */
export const CHRISTMAS_HANG_MOTION: HangMotionConfig = Object.freeze({
  flight: Object.freeze({ durationMs: 800, outward: 1.5, lift: -0.75 }),
  move: Object.freeze({ durationMs: 500, hopHeight: 0.3 }),
  swing: Object.freeze({ amplitudeRad: 0.35, periodMs: 600, decayMs: 400, durationMs: 1200 }),
});

/**
 * MFW-108: the arrival sparkle (star-gold particles that fly out burstRadius and shrink away over durationMs; under reduced motion a
 * static burst held reducedMotionHoldMs). DRAFT (MFW-108 loop decision, not yet reviewed by the owner).
 */
export const CHRISTMAS_HANG_SPARKLE_LOOK: SparkleLook = Object.freeze({
  durationMs: 700,
  burstRadius: 0.5,
  particleSize: 0.05,
  reducedMotionHoldMs: 600,
});

/** Object name of the arrival sparkle mesh (technical). */
export const CHRISTMAS_HANG_SPARKLE_NAME = "christmas-hang-sparkle";
