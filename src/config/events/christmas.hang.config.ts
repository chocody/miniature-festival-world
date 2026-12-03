/*
 * MFW-107 (backlog 16.21): hang mode. Three-free. Every value here is technical (no product number).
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
