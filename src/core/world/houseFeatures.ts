import type { InstanceTransform } from "./riverEnvironment";

/*
 * MFW-105: house features (window glasses) placed on house instances, moved unchanged from riverEnvironment.ts so the Christmas
 * village reuses them without pulling the river module into its chunk. Pure, three-free; riverEnvironment.ts re-exports both.
 */

/** Offset in a prop's local frame (local +Z = the prop's front), multiplied by the instance scale. */
export interface LocalOffset {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad?: number; // added to the prop's yaw (MFW-66: back and side windows face away from the front)
}

/**
 * Features on each house (windows), house by house then offset by offset: position = house.position +
 * R_y(house.yawRad)·(offset·house.scale), with R_y(θ)(x, z) = (x cos θ + z sin θ, −x sin θ + z cos θ); yaw = house.yawRad +
 * (offset.yawRad ?? 0); scale is the house's.
 */
export function resolveHouseFeatures(
  houses: readonly InstanceTransform[],
  offsets: readonly LocalOffset[],
): InstanceTransform[] {
  const out: InstanceTransform[] = [];
  for (const house of houses) {
    const cos = Math.cos(house.yawRad);
    const sin = Math.sin(house.yawRad);
    for (const o of offsets) {
      const x = o.x * house.scale;
      const z = o.z * house.scale;
      out.push({
        position: {
          x: house.position.x + x * cos + z * sin,
          y: house.position.y + o.y * house.scale,
          z: house.position.z - x * sin + z * cos,
        },
        yawRad: house.yawRad + (o.yawRad ?? 0),
        scale: house.scale,
      });
    }
  }
  return out;
}
