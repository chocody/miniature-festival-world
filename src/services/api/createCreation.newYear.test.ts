// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ACTIVE_EVENT_OVERRIDE_ENV } from "@/config/activeEvent.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { FestivalEventId } from "@/config/events/types";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { nearestFreeSkySlot, skySlots, skyZoneCapacity } from "@/core/world/constellationSky";
import { isServerActiveEvent } from "./activeEvent";
import { barrierOnZoneCounts, makeCreateBody, makeCreateRequest, makeTestCipher, recordingRepository } from "./__fixtures__/createCreation";
import { handleCreateCreation, type CreateCreationDeps } from "./createCreation";
import { createInMemoryCreationRepository } from "./inMemoryCreationRepository";
import type { PublicCreation } from "./creationTypes";
import type { BackendEnv } from "./creationRepositoryFactory";

const NOW_MS = Date.parse("2026-12-28T12:00:00+07:00");
const ENV = ACTIVE_EVENT_OVERRIDE_ENV;

async function setup(env: BackendEnv, constantOverride: FestivalEventId | null, isProduction: boolean, nowMs = NOW_MS) {
  const repo = createInMemoryCreationRepository({ now: () => nowMs });
  const { repo: rec, inserts } = recordingRepository(repo);
  const { cipher } = await makeTestCipher();
  const deps: CreateCreationDeps = {
    getRepository: () => rec,
    getCipher: async () => cipher,
    isProduction,
    now: () => nowMs,
    isEventActive: (id, t) => isServerActiveEvent(id, t, { env, constantOverride }),
  };
  const post = (body: unknown) => handleCreateCreation(makeCreateRequest(body), deps);
  return { inserts, post };
}

const SLOTS = skySlots(NEW_YEAR_SKY);
const starBody = (coord: object = SLOTS[0], extra: object = {}) =>
  makeCreateBody({ eventId: "new_year", appearance: { design: STAR_DESIGN_IDS[0] }, coord, ...extra });

describe("POST /api/creations for new_year (MFW-127)", () => {
  it("NC1 production refuses new_year before its window, even with the env override", async () => {
    for (const constant of ["loy_krathong", null] as const) {
      const { inserts, post } = await setup({ VERCEL_ENV: "production", [ENV]: "new_year" }, constant, true, NOW_MS - 86_400_000);
      const res = await post(starBody());
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "event_closed" });
      expect(inserts).toHaveLength(0);
    }
  });

  it("NC2 a preview with the override passes the event, flag and retention gates with the real sky placement", async () => {
    const { inserts, post } = await setup({ VERCEL_ENV: "preview", [ENV]: "new_year" }, "loy_krathong", false);
    const res = await post(starBody());
    expect(res.status).toBe(201);
    const { creation } = (await res.json()) as { creation: PublicCreation };
    expect(creation.appearance).toEqual({ design: STAR_DESIGN_IDS[0] });
    expect(inserts).toHaveLength(1);
    expect(inserts[0].expiresAt.toISOString()).toBe("2027-02-04T17:00:00.000Z");
  });

  it("NC3 a preview without the override stays on Loy; Loy still creates", async () => {
    // Loy expires 2026-12-24T17:00Z, so this case runs on 2026-11-24 (CREATE_NOW_MS-like); new_year is refused as inactive.
    const { inserts, post } = await setup({ VERCEL_ENV: "preview" }, "loy_krathong", false, Date.parse("2026-11-24T12:00:00Z"));
    const closed = await post(starBody());
    expect(closed.status).toBe(409);
    expect(await closed.json()).toEqual({ error: "event_closed" });
    expect(inserts).toHaveLength(0);
    const loy = await post(makeCreateBody());
    expect(loy.status).toBe(201);
    expect(inserts).toHaveLength(1);
  });

  const openSky = () => setup({ VERCEL_ENV: "preview", [ENV]: "new_year" }, null, false);
  const created = async (res: Response) => {
    expect(res.status).toBe(201);
    const text = await res.text();
    for (const key of ["owner_token", "ownerToken", "private_wish_text", "privateWish"]) expect(text).not.toContain(key);
    return (JSON.parse(text) as { creation: PublicCreation }).creation;
  };

  it("NC4 a free slot is kept, a taken one moves to the nearest free slot, an off-slot spot is snapped", async () => {
    const { post } = await openSky();
    const first = await created(await post(starBody(SLOTS[5])));
    expect(first).toMatchObject({ zoneId: 1, coord: SLOTS[5] });
    const second = await created(await post(starBody(SLOTS[5])));
    expect(second).toMatchObject({ zoneId: 1, coord: nearestFreeSkySlot(NEW_YEAR_SKY, SLOTS[5], [SLOTS[5]]) });
    const off: PlanarZoneCoord = { mode: "PLANAR_ZONE", u: SLOTS[20].u + 0.003, v: SLOTS[20].v };
    expect((await created(await post(starBody(off)))).coord).toEqual(SLOTS[20]);
  });

  it("NC5 a full zone opens the next one", async () => {
    const { post, inserts } = await openSky();
    for (const slot of SLOTS) await created(await post(starBody(slot)));
    expect(inserts).toHaveLength(skyZoneCapacity(NEW_YEAR_SKY));
    expect(new Set(inserts.map((i) => JSON.stringify(i.coord))).size).toBe(skyZoneCapacity(NEW_YEAR_SKY));
    expect(await created(await post(starBody(SLOTS[7])))).toMatchObject({ zoneId: 2, coord: SLOTS[7] });
  });

  it("NC6 two visitors on one slot: one keeps it, the other gets the nearest free slot", async () => {
    const repo = barrierOnZoneCounts(createInMemoryCreationRepository({ now: () => NOW_MS }), 2);
    const { cipher } = await makeTestCipher();
    const deps: CreateCreationDeps = {
      getRepository: () => repo,
      getCipher: async () => cipher,
      isProduction: false,
      now: () => NOW_MS,
      isEventActive: () => true,
    };
    const both = await Promise.all([1, 2].map(() => handleCreateCreation(makeCreateRequest(starBody(SLOTS[3])), deps)));
    const coords = (await Promise.all(both.map(created))).map((c) => c.coord);
    expect(coords).toContainEqual(SLOTS[3]);
    expect(coords).toContainEqual(nearestFreeSkySlot(NEW_YEAR_SKY, SLOTS[3], [SLOTS[3]]));
  });

  it("NC7 refuses a coord that is not on the sky, and contact details in a public wish", async () => {
    const { post, inserts } = await openSky();
    for (const coord of [
      { mode: "CYLINDRICAL_SURFACE", tierId: 0, angleDeg: 45, heightRatio: 0.375 },
      { mode: "PLANAR_ZONE", u: 1.2, v: 0.5 },
      { mode: "PLANAR_ZONE", u: 0.5, v: -0.1 },
      { x: 1, y: 2, z: 3 },
    ]) {
      expect((await post(starBody(coord))).status).toBe(400);
    }
    const pii = await post(starBody(SLOTS[0], { wishText: "โทรหาเราที่ 081-234-5678", wishVisibility: "public" }));
    expect(pii.status).toBe(422);
    expect(inserts).toHaveLength(0);
  });

  it("NC8 a full sky answers 409 and stores nothing", async () => {
    const { repo, inserts } = recordingRepository(createInMemoryCreationRepository({ now: () => NOW_MS }));
    const { cipher } = await makeTestCipher();
    const res = await handleCreateCreation(makeCreateRequest(starBody()), {
      getRepository: () => repo,
      getCipher: async () => cipher,
      isProduction: false,
      now: () => NOW_MS,
      isEventActive: () => true,
      getPlacementStrategy: () => ({ acceptsCoord: () => true, place: async () => null }),
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "event_closed" });
    expect(inserts).toHaveLength(0);
  });
});
