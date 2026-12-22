import type { PickedWish } from "./randomWish";

/*
 * MFW-175, MFW-176: what the interface hands a scene to open someone's wish. The interface picks the wish and opens its bubble; the scene
 * only flies there and says when it arrived or when the visitor took the camera.
 */

export interface WishFlight extends PickedWish {
  readonly seq: number;
}

/** Scene prop, only in WORLD_EXPLORE. */
export interface WishFlightProps {
  readonly flight: WishFlight | null;
  /** The camera got there. Never after a cancel. */
  readonly onArrive: (seq: number) => void;
  /** The visitor took the camera, or the creation is gone. */
  readonly onCancel: () => void;
}
