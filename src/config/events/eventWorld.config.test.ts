// @vitest-environment node
import { describe, expect, it } from "vitest";
import { EVENT_WORLDS, eventZoneTopology } from "./eventWorld.config";
import { getEventCopy } from "./eventCopy.config";
import { FESTIVAL_EVENT_IDS } from "./types";

describe("event world table (MFW-100)", () => {
  it("EW1 christmas is the linear tree, the 7 others the ring river, frozen", () => {
    expect(EVENT_WORLDS.christmas).toEqual({ scene: "TREE", zoneTopology: "linear" });
    expect(eventZoneTopology("christmas")).toBe("linear");
    const others = FESTIVAL_EVENT_IDS.filter((id) => id !== "christmas");
    expect(others).toHaveLength(7);
    for (const id of others) {
      expect({ id, world: EVENT_WORLDS[id] }).toEqual({ id, world: { scene: "RIVER", zoneTopology: "ring" } });
      expect(eventZoneTopology(id)).toBe("ring");
    }
    expect(Object.keys(EVENT_WORLDS).sort()).toEqual([...FESTIVAL_EVENT_IDS].sort());
    expect(Object.isFrozen(EVENT_WORLDS)).toBe(true);
    for (const id of FESTIVAL_EVENT_IDS) expect(Object.isFrozen(EVENT_WORLDS[id])).toBe(true);
  });

  it("EW1 (MFW-110) every linear event has vertical navigator copy", () => {
    for (const id of FESTIVAL_EVENT_IDS.filter((e) => EVENT_WORLDS[e].zoneTopology === "linear")) {
      const vertical = getEventCopy(id).zoneNav.vertical;
      expect(vertical).not.toBeNull();
      expect(vertical!.up.length).toBeGreaterThan(0);
      expect(vertical!.down.length).toBeGreaterThan(0);
    }
  });
});
