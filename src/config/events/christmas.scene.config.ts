import {
  CAMERA_FLIGHT_OFFSET,
  CAMERA_FLIGHT_SPRING_CONFIG,
  CAMERA_PAN_REST_EPSILON,
  CAMERA_PAN_STOP_SPEED,
} from "@/config/camera.config";
import { LOOK_PALETTE } from "@/config/look.config";
import type { MatteMaterialSpec } from "@/config/scene.config";
import { RIVER_STRETCH_SWITCH_HYSTERESIS, ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import type { TreeRiseConfig } from "@/core/camera/treeGrowth";
import type { TreeRigConfig } from "@/core/camera/treeRig";
import { CHRISTMAS_CAMERA_ELEVATION_DEG } from "./christmas.camera.config";
import { CHRISTMAS_SNOW_MATERIAL } from "./christmas.look.config";
import { CHRISTMAS_TREE, TREE_RADIUS_MAX } from "./christmas.tree.config";

/*
 * MFW-100 (plan L16 §16.14): the Christmas scene shell and the placeholder clay tree. Three-free (the renderer in
 * src/components/canvas3d/christmas/ builds the meshes). Lengths are world units.
 */

export interface ChristmasStarLook {
  readonly points: number;
  readonly outerRadius: number;
  readonly innerRadius: number;
  readonly depth: number;
  readonly material: MatteMaterialSpec;
}

export interface ChristmasTreeLook {
  readonly foliage: MatteMaterialSpec;
  readonly trunk: MatteMaterialSpec;
  readonly trunkRadius: number;
  readonly star: ChristmasStarLook;
}

/** Placeholder clay tree look. DRAFT (plan R1 / row 69): owner reviews from MFW-100 screenshots. */
export const CHRISTMAS_TREE_LOOK: ChristmasTreeLook = Object.freeze({
  foliage: Object.freeze({ color: LOOK_PALETTE.canopy, roughness: 1, metalness: 0, flatShading: false }),
  trunk: Object.freeze({ color: LOOK_PALETTE.trunk, roughness: 1, metalness: 0, flatShading: false }),
  trunkRadius: 0.25,
  star: Object.freeze({
    points: 5,
    outerRadius: 0.35,
    innerRadius: 0.15,
    depth: 0.12,
    material: Object.freeze({
      color: LOOK_PALETTE.flowerYellow,
      roughness: 1,
      metalness: 0,
      flatShading: false,
      emissive: LOOK_PALETTE.lanternGlow,
      emissiveIntensity: 0.6,
    }),
  }),
});

/**
 * Height of the star shape (top point to the two lower points): outerRadius·(1 + cos(π/points)). The two lower points sit on
 * the top of tier 0. Derived from the DRAFT star look.
 */
export const CHRISTMAS_STAR_HEIGHT =
  CHRISTMAS_TREE_LOOK.star.outerRadius * (1 + Math.cos(Math.PI / CHRISTMAS_TREE_LOOK.star.points));

/** Plain snow ground disc at groundY. DRAFT (plan R1 / row 69): owner reviews from MFW-100 screenshots. */
export const CHRISTMAS_SNOW_GROUND = Object.freeze({
  radius: 16,
  segments: 48,
  material: CHRISTMAS_SNOW_MATERIAL,
});

/**
 * Reserved gift-pile anchor at the trunk base, on the ground. Distance from the axis = trunkRadius + footprintRadius; the anchor
 * never depends on the band count, so it does not move when the tree grows. 16.19 scales MFW-124's `gift_pile_01` into this
 * footprint and height. DRAFT (plan R1 / row 69): owner reviews from MFW-100 screenshots.
 */
export const CHRISTMAS_GIFT_PILE_RESERVATION = Object.freeze({ angleDeg: 0, footprintRadius: 0.5, height: 0.5 });

// Technical numbers (lead decision, MFW-100).
/** Radial segments of every crown and skirt frustum. */
export const CHRISTMAS_TREE_RADIAL_SEGMENTS = 24;
/** Radial segments of the trunk. */
export const CHRISTMAS_TRUNK_RADIAL_SEGMENTS = 12;
/** Most skirt tiers mounted at once: the streamed band window (2·radius + 1 bands) × tiers per band (15). */
export const CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP = (2 * ZONE_STREAM_LOAD_RADIUS + 1) * CHRISTMAS_TREE.skirtTiersPerBand;
/** Camera distance from the focus: the river's, so near and far behave the same. */
export const CHRISTMAS_CAMERA_DISTANCE = Math.hypot(...CAMERA_FLIGHT_OFFSET);

/**
 * MFW-103: world units of depth the focus must pass a band boundary before the current band changes (no flip-flop at a boundary).
 * Reuses the river's technical DRAFT RIVER_STRETCH_SWITCH_HYSTERESIS.
 */
export const CHRISTMAS_BAND_SWITCH_HYSTERESIS = RIVER_STRETCH_SWITCH_HYSTERESIS;

/** MFW-103: a horizontal drag moves the tree surface at this radius under the finger (the widest tier). Technical. */
export const CHRISTMAS_ORBIT_DRAG_RADIUS = TREE_RADIUS_MAX;

/**
 * MFW-103: the tree camera rig's constants (orbit + vertical travel). Frozen. Here rather than in christmas.camera.config.ts, which
 * stays import-free (tests/unit/growing-tree-boundary.test.ts B1).
 */
export const CHRISTMAS_TREE_RIG: TreeRigConfig = Object.freeze({
  cameraDistance: CHRISTMAS_CAMERA_DISTANCE,
  elevationDeg: CHRISTMAS_CAMERA_ELEVATION_DEG,
  orbitDragRadius: CHRISTMAS_ORBIT_DRAG_RADIUS,
  bandSwitchHysteresis: CHRISTMAS_BAND_SWITCH_HYSTERESIS,
});

/** MFW-109: the tree rise's fixed integration step (ms). Technical: react-spring's own fixed step. */
const TREE_RISE_STEP_MS = 1;

/**
 * MFW-109 (16.23): the spring that raises the tree by one band when the band count grows. The camera-flight spring (no new
 * product number); it rests with the camera pan's epsilon / stop speed. Frozen.
 */
export const CHRISTMAS_TREE_RISE: TreeRiseConfig = Object.freeze({
  ...CAMERA_FLIGHT_SPRING_CONFIG,
  stepMs: TREE_RISE_STEP_MS,
  restEpsilon: CAMERA_PAN_REST_EPSILON,
  restSpeed: CAMERA_PAN_STOP_SPEED,
});
