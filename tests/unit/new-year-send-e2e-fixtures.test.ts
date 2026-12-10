// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_STAR_SPARKLE_NAME } from "../../src/config/events/newYear.flight.config";
import { NEW_YEAR_COPY } from "../../src/config/events/newYear.copy";
import { NEW_YEAR_SEND_GHOST_NAME, SEND_GHOST_USERDATA_KEY } from "../../src/config/events/newYear.send.config";
import { HANG_MOTION_PHASES } from "../../src/core/effects/treeHangMotion";
import { COORD_KEYS } from "../../src/core/coordinates/validateCoord";
import type { FlickVerdict } from "../../src/core/interaction/flick";
import { E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS } from "../e2e/fixtures/newYearStarFixtures";
import {
  E2E_NEW_YEAR_FLICK_UP,
  E2E_NEW_YEAR_NEXT,
  E2E_NEW_YEAR_SEND_BUTTON,
  E2E_NEW_YEAR_SEND_GHOST_KEY,
  E2E_NEW_YEAR_SEND_GHOST_NAME,
  E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS,
  E2E_NEW_YEAR_STAR_SPARKLE_NAME,
  E2E_NEW_YEAR_WISH_TEXT_LABEL,
  NEW_YEAR_E2E_SEND_KEYS,
  NEW_YEAR_E2E_STAR_MOTION_PHASES,
} from "../e2e/fixtures/newYearSendFixtures";

describe("new year send e2e fixtures (MFW-141)", () => {
  it("NSF1 each literal equals its app constant", () => {
    expect([...NEW_YEAR_E2E_SEND_KEYS]).toEqual([...COORD_KEYS.PLANAR_ZONE].sort());
    expect(E2E_NEW_YEAR_SEND_BUTTON).toBe(NEW_YEAR_COPY.ritual.releaseButton);
    expect(E2E_NEW_YEAR_NEXT).toBe(NEW_YEAR_COPY.customizer.done);
    expect(E2E_NEW_YEAR_NEXT).toBe(NEW_YEAR_COPY.wish.submit);
    expect(E2E_NEW_YEAR_WISH_TEXT_LABEL).toBe(NEW_YEAR_COPY.wish.textLabel);
    expect(E2E_NEW_YEAR_SEND_GHOST_NAME).toBe(NEW_YEAR_SEND_GHOST_NAME);
    expect(E2E_NEW_YEAR_SEND_GHOST_KEY).toBe(SEND_GHOST_USERDATA_KEY);
    const up: FlickVerdict = "FLICK_UP";
    expect(E2E_NEW_YEAR_FLICK_UP).toBe(up);
    expect(E2E_NEW_YEAR_SEND_GHOST_READY_TIMEOUT_MS).toBe(E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS);
  });

  it("NSF2 (MFW-142) the star flight literals equal their app constants", () => {
    expect([...NEW_YEAR_E2E_STAR_MOTION_PHASES]).toEqual([...HANG_MOTION_PHASES]);
    expect(E2E_NEW_YEAR_STAR_SPARKLE_NAME).toBe(NEW_YEAR_STAR_SPARKLE_NAME);
  });
});
