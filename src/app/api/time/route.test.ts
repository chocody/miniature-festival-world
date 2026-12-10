// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ io: async () => undefined }));

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/time", () => {
  it("TR1 exports only GET and answers { now } with no-store", async () => {
    const mod = await import("./route");
    expect(Object.keys(mod)).toEqual(["GET"]);
    const before = Date.now();
    const res = await mod.GET();
    const after = Date.now();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["now"]);
    expect(body.now).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const ms = Date.parse(body.now);
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(after);
  });

  it("TR2 needs no DB env and leaks no private keys", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    const text = await res.text();
    for (const key of ["owner_token", "owner_token_hash", "private_wish_text"]) expect(text).not.toContain(key);
  });
});
