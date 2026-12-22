import { describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DEFAULT_DESIGN } from "@/config/starDesigns.config";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import { nearestFreeSkySlot, skySlots, spreadFreeSkySlot } from "@/core/world/constellationSky";
import { createNewYearReleaseAdapter } from "./newYearReleaseAdapter";
import { slotsOfBand } from "@/core/world/growingTree";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { buildReleaseCoord } from "@/core/ritual";
import type { BuilderAppearanceState, ReleaseLandingContext, ReleaseZoneView } from "./releaseAdapter";
import type { PublicCreation } from "./creationTypes";
import { createDefaultReleaseAdapters } from "./releaseAdapters";

const slot = (i: number) => skySlots(NEW_YEAR_SKY)[i];
const registry = createDefaultReleaseAdapters();
const adapter = registry.get("new_year")!;
const SPOT = { laneId: 1, progress: 0.3, lateralOffset: 0.05 };
const TREE = slotsOfBand(CHRISTMAS_TREE, 1)[0];
const item = (coord: unknown) => ({ coord }) as PublicCreation;
const ctxFor = (view: ReleaseZoneView) => {
  const now = vi.fn(() => 1);
  const ctx: ReleaseLandingContext = { sceneTier: true, now, readZone: () => view };
  return { ctx, now };
};
const z = (zoneId: number, items: PublicCreation[] = []): ReleaseZoneView => ({
  zoneItems: items,
  zone: { eventId: "new_year", zoneId },
});
const none: ReleaseZoneView = { zoneItems: [], zone: null };
const builder = (o: Partial<BuilderAppearanceState>): BuilderAppearanceState => ({
  appearance: null,
  ornamentAppearance: null,
  starAppearance: null,
  ...o,
});

describe("new_year release adapter", () => {
  it("NA0: is in the default registry", () => {
    expect(adapter.eventId).toBe("new_year");
  });

  it("NA1: accepts pier and send only", () => {
    expect(adapter.acceptsOrigin({ kind: "pier" })).toBe(true);
    expect(adapter.acceptsOrigin({ kind: "send", candidate: slot(0) })).toBe(true);
    expect(adapter.acceptsOrigin({ kind: "drop", candidate: SPOT })).toBe(false);
    expect(adapter.acceptsOrigin({ kind: "hang", candidate: TREE })).toBe(false);
  });

  it("NA2: default candidate is a free slot spread over the zone (MFW-178); a full zone gives the first slot", () => {
    const at = (r: number) => createNewYearReleaseAdapter(NEW_YEAR_SKY, () => r);
    const taken = [slot(0), slot(1), slot(2)];
    const ctx = ctxFor(z(1, taken.map(item))).ctx;
    for (const r of [0, 0.3, 0.9]) {
      expect(at(r).defaultCandidate(ctxFor(none).ctx)).toEqual(spreadFreeSkySlot(NEW_YEAR_SKY, [], r, 0.7));
      expect(at(r).defaultCandidate(ctx)).toEqual(spreadFreeSkySlot(NEW_YEAR_SKY, taken, r, 0.7));
    }
    expect(at(0).defaultCandidate(ctx)).not.toEqual(at(0.9).defaultCandidate(ctx));
    expect(at(0.5).defaultCandidate(ctxFor(z(1, skySlots(NEW_YEAR_SKY).map(item))).ctx)).toEqual(slot(0));
    expect(skySlots(NEW_YEAR_SKY)).toContainEqual(adapter.defaultCandidate(ctxFor(none).ctx));
  });

  it("NA3: buildCoord is a fresh 3-key planar coord", () => {
    const c = adapter.buildCoord(slot(5));
    expect(Object.keys(c)).toEqual(["mode", "u", "v"]);
    expect(c).toEqual(slot(5));
    expect(c).not.toBe(slot(5));
    expect(Object.isFrozen(c)).toBe(false);
    expect(parsePersistableCoord(c).ok).toBe(true);
    expect(() => adapter.buildCoord(SPOT)).toThrow(RangeError);
    expect(() => adapter.buildCoord(TREE)).toThrow(RangeError);
    expect(() => adapter.buildCoord({ mode: "PLANAR_ZONE", u: 1.5, v: 0 })).toThrow(RangeError);
  });

  it("NA4: resolveLanding pre-checks the current zone", async () => {
    const a = ctxFor(none);
    expect(await adapter.resolveLanding(slot(0), a.ctx)).toEqual({ landing: slot(0), collided: false });
    expect(a.now).not.toHaveBeenCalled();

    const expected = nearestFreeSkySlot(NEW_YEAR_SKY, slot(0), [slot(0)]);
    const b = await adapter.resolveLanding(slot(0), ctxFor(z(1, [item(slot(0))])).ctx);
    expect(b).toEqual({ landing: expected, collided: true });

    const cyl = await adapter.resolveLanding(slot(0), ctxFor(z(1, [item(TREE)])).ctx);
    expect(cyl).toEqual({ landing: slot(0), collided: false });

    const off = await adapter.resolveLanding({ mode: "PLANAR_ZONE", u: slot(0).u + 0.001, v: slot(0).v }, ctxFor(z(1)).ctx);
    expect(off).toEqual({ landing: slot(0), collided: false });

    const out = await adapter.resolveLanding({ mode: "PLANAR_ZONE", u: -0.2, v: 1.4 }, ctxFor(z(1)).ctx);
    expect(skySlots(NEW_YEAR_SKY)).toContainEqual(out.landing);

    const all = skySlots(NEW_YEAR_SKY);
    expect(all).toHaveLength(56);
    const full = await adapter.resolveLanding(slot(3), ctxFor(z(1, all.map(item))).ctx);
    expect(full).toEqual({ landing: slot(3), collided: false });

    const nan = { mode: "PLANAR_ZONE" as const, u: NaN, v: 0.5 };
    expect(await adapter.resolveLanding(nan, ctxFor(z(1)).ctx)).toEqual({ landing: nan, collided: false });

    expect(await adapter.resolveLanding(SPOT, ctxFor(z(1)).ctx)).toEqual({ landing: SPOT, collided: false });
  });

  it("NA5: didServerMove on slot or zone change", () => {
    const sent = slot(0);
    expect(adapter.didServerMove({ landing: sent, sent, final: slot(0), finalZoneId: 1, sentZoneId: 1 })).toBe(false);
    expect(adapter.didServerMove({ landing: sent, sent, final: slot(1), finalZoneId: 1, sentZoneId: 1 })).toBe(true);
    expect(adapter.didServerMove({ landing: sent, sent, final: slot(0), finalZoneId: 2, sentZoneId: 1 })).toBe(true);
    expect(adapter.didServerMove({ landing: sent, sent, final: slot(0), finalZoneId: 2 })).toBe(false);
    expect(adapter.didServerMove({ landing: sent, sent, final: slot(0), finalZoneId: 2, sentZoneId: null })).toBe(false);
    const off = { mode: "PLANAR_ZONE" as const, u: slot(0).u + 0.0005, v: slot(0).v };
    expect(adapter.didServerMove({ landing: off, sent: off, final: slot(0), finalZoneId: 1, sentZoneId: 1 })).toBe(false);
    const spline = buildReleaseCoord(SPOT);
    expect(adapter.didServerMove({ landing: sent, sent, final: spline, finalZoneId: 1, sentZoneId: 1 })).toBe(true);
  });

  it("NA6: serializeAppearance", () => {
    const d = adapter.serializeAppearance(builder({}));
    expect(d).toEqual({ design: STAR_DEFAULT_DESIGN });
    const star = { design: "star_comet_01" } as BuilderAppearanceState["starAppearance"];
    const s = adapter.serializeAppearance(builder({ starAppearance: star }));
    expect(s).toEqual({ design: "star_comet_01" });
    expect(s).not.toBe(star);
    expect(() => adapter.serializeAppearance(builder({ starAppearance: { design: "ball_01" } as never }))).toThrow();
    expect(() =>
      adapter.serializeAppearance(builder({ starAppearance: { design: "star_classic_01", x: 1 } as never })),
    ).toThrow();
  });

  it("NA8: each adapter carries its reject hint", () => {
    expect(registry.get("new_year")!.rejectHint).toBe("FLICK_TO_SKY");
    expect(registry.get("loy_krathong")!.rejectHint).toBe("DROP_ON_WATER");
    expect(registry.get("christmas")!.rejectHint).toBe("TAP_ON_TREE");
  });
});
