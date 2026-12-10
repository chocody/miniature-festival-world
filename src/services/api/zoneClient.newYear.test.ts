import { describe, expect, it, vi } from "vitest";
import { PUBLIC_CREATION_KEYS } from "./creationTypes";
import { fetchZoneItems } from "./zoneClient";

/* MFW-145: the public zone client keeps a New Year star item to the public allowlist (invariant C). */

const EVENT = "new_year";
const star = (i: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  eventId: EVENT,
  zoneId: 2,
  appearance: { design: "star_sparkle_01" },
  coord: { mode: "PLANAR_ZONE", u: 0.25, v: 0.5 },
  publicWishText: "สวัสดีปีใหม่",
  createdAt: "2026-12-28T12:00:00.000Z",
  expiresAt: "2099-01-01T00:00:00.000Z",
  displayName: null,
  ...extra,
});
const run = (items: unknown[]) =>
  fetchZoneItems(EVENT, 2, {
    fetch: vi.fn(async () => Response.json({ eventId: EVENT, zoneId: 2, limit: 80, items })) as unknown as typeof fetch,
  });

describe("zoneClient new_year (MFW-145)", () => {
  it("ZN1 a star item with secret extras keeps exactly the public keys and its PLANAR_ZONE coord", async () => {
    const extra = { owner_token: "SECRET-A", owner_token_hash: "SECRET-B", private_wish_text: "SECRET-C", ownerToken: "SECRET-D", privateWishText: "SECRET-E" };
    const r = await run([star(1, extra)]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.items[0]).sort()).toEqual([...PUBLIC_CREATION_KEYS].sort());
    const json = JSON.stringify(r.items);
    for (const k of Object.keys(extra)) expect(json).not.toContain(k);
    for (const v of Object.values(extra)) expect(json).not.toContain(String(v));
    expect(r.items[0].coord).toEqual({ mode: "PLANAR_ZONE", u: 0.25, v: 0.5 });
  });

  it("ZN2 a star item with private_wish_text nested in coord or appearance is dropped", async () => {
    const r = await run([
      star(1, { coord: { mode: "PLANAR_ZONE", u: 0.25, v: 0.5, private_wish_text: "w" } }),
      star(2, { appearance: { design: "star_sparkle_01", nested: { private_wish_text: "w" } } }),
      star(3),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items).toHaveLength(1);
    expect(r.items[0].id.endsWith("3")).toBe(true);
  });
});
