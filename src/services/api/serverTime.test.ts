// @vitest-environment node
import { describe, expect, it } from "vitest";
import { serverTimeResponse } from "./serverTime";

describe("serverTimeResponse", () => {
  it("TS1 returns only { now } with no-store", async () => {
    const res = serverTimeResponse(Date.parse("2026-12-31T16:59:59.123Z"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({ now: "2026-12-31T16:59:59.123Z" });
    expect(Object.keys(body)).toEqual(["now"]);
  });
});
