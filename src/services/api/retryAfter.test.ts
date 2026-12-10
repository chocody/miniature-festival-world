import { describe, expect, it } from "vitest";
import { RETRY_AFTER_MAX_SECONDS } from "@/config/retryAfter.config";
import { parseRetryAfterSeconds } from "./retryAfter";

const NOW = Date.parse("2026-12-20T00:00:00.000Z");
const DATE = "Sun, 20 Dec 2026 00:00:10 GMT";

describe("parseRetryAfterSeconds (MFW-121)", () => {
  it("RA1 reads delta-seconds", () => {
    expect(parseRetryAfterSeconds("3", NOW)).toBe(3);
    expect(parseRetryAfterSeconds(" 3 ", NOW)).toBe(3);
    expect(parseRetryAfterSeconds("0", NOW)).toBe(0);
  });
  it("RA2 reads an HTTP-date, rounding up, never negative", () => {
    expect(parseRetryAfterSeconds(DATE, NOW)).toBe(10);
    expect(parseRetryAfterSeconds(DATE, NOW + 500)).toBe(10);
    expect(parseRetryAfterSeconds(DATE, NOW + 60_000)).toBe(0);
  });
  it("RA3 unknown values mean no wait", () => {
    for (const v of [null, "", "abc", "-1", "1.5"]) expect(parseRetryAfterSeconds(v, NOW)).toBe(0);
  });
  it("RA4 clamps to the timer ceiling", () => {
    expect(parseRetryAfterSeconds("99999999999", NOW)).toBe(RETRY_AFTER_MAX_SECONDS);
  });
});
