// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ACTIVE_EVENT_OVERRIDE_ENV } from "@/config/activeEvent.config";
import type { FestivalEventId } from "@/config/events/types";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { isServerActiveEvent } from "./activeEvent";
import { makeCreateBody, makeCreateRequest, makeTestCipher, recordingRepository } from "./__fixtures__/createCreation";
import { handleCreateCreation, type CreateCreationDeps } from "./createCreation";
import { getCreationPlacementStrategy } from "./creationPlacement";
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
    // Stand-in: new_year has no placement strategy until 17.7.
    getPlacementStrategy: () => getCreationPlacementStrategy("loy_krathong"),
  };
  const post = (body: unknown) => handleCreateCreation(makeCreateRequest(body), deps);
  return { inserts, post };
}

const starBody = () => makeCreateBody({ eventId: "new_year", appearance: { design: STAR_DESIGN_IDS[0] } });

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

  it("NC2 a preview with the override passes the event, flag and retention gates (injected placement strategy)", async () => {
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

  it("NC4 new_year has no real placement strategy yet, so the real route still answers 409", () => {
    // Story 17.7 registers it. When it does, flip this assertion on purpose and add a real-route 201 test.
    expect(getCreationPlacementStrategy("new_year")).toBeNull();
  });
});
