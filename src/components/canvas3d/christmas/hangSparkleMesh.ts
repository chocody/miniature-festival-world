import { CHRISTMAS_HANG_SPARKLE_NAME } from "@/config/events/christmas.hang.config";
import { CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import {
  createSparkleMesh,
  disposeSparkleMesh,
  writeSparkleInstances,
  type SparkleMesh,
} from "../effects/sparkleMesh";

/*
 * MFW-108 (hang flight): the arrival sparkle of a hung ornament. MFW-142 moved the body to effects/sparkleMesh.ts (New Year may not
 * import canvas3d/christmas/**); these are the Christmas names for it: the star's matte material spec and the hang sparkle name.
 */

export type HangSparkleMesh = SparkleMesh;

export function createHangSparkleMesh(burstCapacity: number, particlesPerBurst: number): HangSparkleMesh {
  return createSparkleMesh(burstCapacity, particlesPerBurst, CHRISTMAS_HANG_SPARKLE_NAME, CHRISTMAS_TREE_LOOK.star.material);
}

export const writeHangSparkleInstances = writeSparkleInstances;
export const disposeHangSparkleMesh = disposeSparkleMesh;
