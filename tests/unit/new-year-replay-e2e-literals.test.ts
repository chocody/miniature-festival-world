// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newYearCountdownConfig, newYearShowReplayConfig } from "../../src/config/events/newYear.config";
import { NEW_YEAR_COPY } from "../../src/config/events/newYear.copy";
import { E2E_NEW_YEAR_REPLAY } from "../e2e/fixtures/newYearReplayFixtures";

describe("new year replay e2e literals (MFW-177)", () => {
  it("LIT1 every literal equals its app source", () => {
    expect(E2E_NEW_YEAR_REPLAY).toMatchObject({
      start: NEW_YEAR_COPY.countdown!.replay,
      stop: NEW_YEAR_COPY.countdown!.stopReplay,
      cancelCreate: NEW_YEAR_COPY.create.cancel,
      ...newYearShowReplayConfig,
      showMs: newYearCountdownConfig.showMs,
    });
  });
});
