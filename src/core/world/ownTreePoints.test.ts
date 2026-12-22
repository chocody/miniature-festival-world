// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { slotsOfBand, treeCoordDepth } from "./growingTree";
import { ownTreePoints } from "./ownTreePoints";

const coord = slotsOfBand(CHRISTMAS_TREE, 5)[7];
const item = (id: string) => ({ id, coord }) as unknown as PublicCreation;

describe("this device's ornaments in the overview (MFW-173)", () => {
  it("OP1 a streamed ornament is at its own place, others mark their band once, a removed one is left out", () => {
    const own = [
      { id: "a", zoneId: 5 },
      { id: "b", zoneId: 2 },
      { id: "c", zoneId: 2 },
      { id: "gone", zoneId: 5 },
      { id: "future", zoneId: 9 },
    ];
    const points = ownTreePoints(CHRISTMAS_TREE, 5, own, { 5: [item("a")] });
    expect(points).toHaveLength(2);
    expect(points[0].depth).toBeCloseTo(treeCoordDepth(CHRISTMAS_TREE, coord), 9);
    expect(points[0].angleRad).toBeCloseTo((coord.angleDeg * Math.PI) / 180, 9);
    expect(points[1]).toEqual({ depth: 6 + 4.125 / 2, radius: 0, angleRad: null }); // band 2: under the crown of 6, 4.125 high
  });

  it("OP2 nothing hung, nothing shown", () => {
    expect(ownTreePoints(CHRISTMAS_TREE, 5, [], {})).toEqual([]);
  });
});
