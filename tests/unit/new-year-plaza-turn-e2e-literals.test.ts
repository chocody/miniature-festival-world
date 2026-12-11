// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_PLAZA_TURN_GROUP_NAME } from "@/components/canvas3d/newYear/newYearSceneNames";
import { E2E_NEW_YEAR_PLAZA_TURN_GROUP_NAME } from "../e2e/fixtures/newYearPlazaTurnFixtures";

describe("new year plaza turn e2e literals (MFW-167)", () => {
  it("LPT1 the literal equals the app constant", () => {
    expect(E2E_NEW_YEAR_PLAZA_TURN_GROUP_NAME).toBe(NEW_YEAR_PLAZA_TURN_GROUP_NAME);
  });
});
