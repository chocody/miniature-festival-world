import { describe, expect, it } from "vitest";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import { DRAG_START_DISTANCE_PX } from "@/config/interaction.config";
import {
  NEW_YEAR_FLICK,
  NEW_YEAR_SEND_GHOST_NAME,
  SEND_GHOST_USERDATA_KEY,
  SKY_SEND_TAP_TOLERANCE,
} from "./newYear.send.config";
import { SKY_STAR_HIT_RADIUS } from "./newYear.sky.config";

describe("newYear.send.config (MFW-141)", () => {
  it("SCS1 the flick is frozen; DRAFT distance = one touch target (> drag start), speed 0.3, angle 35; tap tolerance = hit radius", () => {
    expect(Object.isFrozen(NEW_YEAR_FLICK)).toBe(true);
    expect(NEW_YEAR_FLICK.minDistancePx).toBe(MIN_TOUCH_TARGET_PX);
    expect(NEW_YEAR_FLICK.minDistancePx).toBeGreaterThan(DRAG_START_DISTANCE_PX);
    expect(NEW_YEAR_FLICK.maxAngleFromVerticalDeg).toBe(35);
    expect(NEW_YEAR_FLICK.minSpeedPxPerMs).toBe(0.3);
    expect(SKY_SEND_TAP_TOLERANCE).toBe(SKY_STAR_HIT_RADIUS);
    expect(NEW_YEAR_SEND_GHOST_NAME).toBe("new-year-send-ghost");
    expect(SEND_GHOST_USERDATA_KEY).toBe("sendGhost");
  });
});
