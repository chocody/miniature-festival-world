// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DEFAULT_KRATHONG_APPEARANCE } from "@/core/customization";
import { STAR_DESIGN_LABELS } from "@/config/customizer.config";
import { starDesignThumbnailUrl } from "@/config/starModels.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import {
  findInspectedCreation,
  findInspectedOrnament,
  findInspectedStar,
  inspectDesignThumbnail,
  inspectTapOutcome,
  pickInspectedCreation,
  type InspectableSource,
} from "./inspectedCreation";

const src = (id: string, wish?: unknown, displayName?: unknown): InspectableSource =>
  ({ id, appearance: DEFAULT_KRATHONG_APPEARANCE, publicWishText: wish, displayName }) as InspectableSource;

describe("pickInspectedCreation", () => {
  it("copies only the allowlisted keys", () => {
    const withExtras = {
      ...src("a", "ขอให้สมหวัง"),
      ownerToken: "TOKEN-VALUE",
      ownerTokenHash: "HASH-VALUE",
      privateWishText: "PRIVATE-VALUE",
      zoneId: 7,
      createdAtMs: 123456789,
      coord: { mode: "SPLINE_PATH", marker: "COORD-VALUE" },
    } as unknown as InspectableSource;
    const result = pickInspectedCreation(withExtras);
    expect(Object.keys(result)).toEqual(["id", "appearance", "publicWishText", "displayName"]);
    const json = JSON.stringify(result);
    for (const v of ["TOKEN-VALUE", "HASH-VALUE", "PRIVATE-VALUE", "COORD-VALUE", "123456789"]) expect(json).not.toContain(v);
  });
  it("normalises the wish", () => {
    expect(pickInspectedCreation(src("a", "ขอให้สมหวัง")).publicWishText).toBe("ขอให้สมหวัง");
    expect(pickInspectedCreation(src("a", "   ")).publicWishText).toBeNull();
    expect(pickInspectedCreation(src("a", undefined)).publicWishText).toBeNull();
    expect(pickInspectedCreation(src("a", null)).publicWishText).toBeNull();
    expect(pickInspectedCreation(src("a", 42)).publicWishText).toBeNull();
  });
});

describe("pickInspectedCreation displayName (owner decision 29)", () => {
  it("keeps the name only next to an open wish", () => {
    expect(pickInspectedCreation(src("a", "ขอให้สมหวัง", "น้องมะลิ")).displayName).toBe("น้องมะลิ");
    expect(pickInspectedCreation(src("a", null, "น้องมะลิ")).displayName).toBeNull();
    expect(pickInspectedCreation(src("a", "   ", "น้องมะลิ")).displayName).toBeNull();
  });
  it("whitespace, missing or non-string names become null", () => {
    expect(pickInspectedCreation(src("a", "x", "   ")).displayName).toBeNull();
    expect(pickInspectedCreation(src("a", "x", undefined)).displayName).toBeNull();
    expect(pickInspectedCreation(src("a", "x", null)).displayName).toBeNull();
    expect(pickInspectedCreation(src("a", "x", 42)).displayName).toBeNull();
  });
});

describe("findInspectedCreation", () => {
  it("finds by id", () => {
    const a = src("a", "x");
    const b = src("b", "y");
    expect(findInspectedCreation([a, b], "b")).toEqual(pickInspectedCreation(b));
    expect(findInspectedCreation([a, b], "zzz")).toBeNull();
    expect(findInspectedCreation([], "a")).toBeNull();
  });
});

describe("inspectTapOutcome (MFW-80)", () => {
  const owned = (id: string) => id === "mine";
  it("I1: own krathong → panel; another person's open wish → bubble; closed wish → none", () => {
    expect(inspectTapOutcome(pickInspectedCreation(src("mine", "hi")), owned)).toBe("panel");
    expect(inspectTapOutcome(pickInspectedCreation(src("mine", null)), owned)).toBe("panel");
    expect(inspectTapOutcome(pickInspectedCreation(src("other", "hi")), owned)).toBe("bubble");
    expect(inspectTapOutcome(pickInspectedCreation(src("other", null)), owned)).toBe("none");
  });
});

describe("MFW-112 ornaments", () => {
  const ornament = (id: string, design: string, wish: string | null, displayName: string | null = null): PublicCreation =>
    ({
      id,
      eventId: "christmas",
      zoneId: 1,
      appearance: { design },
      coord: { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg: 0, heightRatio: 0.5 },
      publicWishText: wish,
      createdAt: "2026-12-20T00:00:00.000Z",
      expiresAt: "2027-01-20T00:00:00.000Z",
      displayName,
    }) as PublicCreation;

  it("IC1 pickInspectedCreation keeps an ornament appearance", () => {
    expect(pickInspectedCreation({ id: "a", appearance: { design: "bell_01" } }).appearance).toEqual({ design: "bell_01" });
  });

  it("IC2 findInspectedOrnament finds an id in the second band; unknown id or non-ornament appearance → null", () => {
    const streamed = { 1: [ornament("a1", "ball_01", "x")], 2: [ornament("b1", "star_01", null), ornament("b2", "bell_01", "ขอให้สุขสันต์")] };
    expect(findInspectedOrnament(streamed, "b2")).toEqual({ id: "b2", appearance: { design: "bell_01" }, publicWishText: "ขอให้สุขสันต์", displayName: null });
    expect(findInspectedOrnament(streamed, "zz")).toBeNull();
    const krathong = { ...ornament("k1", "ball_01", "x"), appearance: { ...DEFAULT_KRATHONG_APPEARANCE } } as unknown as PublicCreation;
    expect(findInspectedOrnament({ 3: [krathong] }, "k1")).toBeNull();
    expect(findInspectedOrnament({ 3: [ornament("u1", "unknown_01", "x")] }, "u1")).toBeNull();
  });

  it("IC3 secret keys on a store item never reach the result (invariant C)", () => {
    const leaky = {
      ...ornament("s1", "gift_01", "ขอให้สุขสันต์", "มะลิ"),
      ownerToken: "TOKEN-SECRET",
      owner_token_hash: "HASH-SECRET",
      private_wish_text: "PRIV-SECRET",
      privateWishText: "PRIV2-SECRET",
    } as unknown as PublicCreation;
    const result = findInspectedOrnament({ 4: [leaky] }, "s1")!;
    expect(Object.keys(result)).toEqual(["id", "appearance", "publicWishText", "displayName"]);
    expect(Object.keys(result.appearance)).toEqual(["design"]);
    const json = JSON.stringify(result);
    for (const v of ["TOKEN-SECRET", "HASH-SECRET", "PRIV-SECRET", "PRIV2-SECRET", "ownerToken", "owner_token_hash", "private_wish_text", "privateWishText"]) {
      expect(json).not.toContain(v);
    }
  });

  it("IC4 a whitespace-only wish clears the wish and the name", () => {
    const result = findInspectedOrnament({ 1: [ornament("w1", "ball_01", "   ", "มะลิ")] }, "w1")!;
    expect(result.publicWishText).toBeNull();
    expect(result.displayName).toBeNull();
  });

  it("IC5 inspectDesignThumbnail: the christmas picker entry; unknown design, Loy and no event → null", () => {
    expect(inspectDesignThumbnail("christmas", { design: "star_01" })).toEqual({
      designId: "star_01",
      label: "ดาว",
      url: "/ui/ornament-designs/star_01.png",
    });
    expect(inspectDesignThumbnail("christmas", { design: "nope" } as never)).toBeNull();
    expect(inspectDesignThumbnail("loy_krathong", DEFAULT_KRATHONG_APPEARANCE)).toBeNull();
    expect(inspectDesignThumbnail(null, { design: "star_01" })).toBeNull();
    expect(inspectDesignThumbnail("christmas", DEFAULT_KRATHONG_APPEARANCE)).toBeNull();
  });

  it("IC6 inspectTapOutcome on ornaments", () => {
    const owned = (id: string) => id === "mine";
    expect(inspectTapOutcome(findInspectedOrnament({ 1: [ornament("mine", "ball_01", null)] }, "mine")!, owned)).toBe("panel");
    expect(inspectTapOutcome(findInspectedOrnament({ 1: [ornament("o1", "ball_01", "hi")] }, "o1")!, owned)).toBe("bubble");
    expect(inspectTapOutcome(findInspectedOrnament({ 1: [ornament("o2", "ball_01", null)] }, "o2")!, owned)).toBe("none");
  });
});

describe("findInspectedStar (MFW-145)", () => {
  const starItem = (id: string, design: string, wish: string | null, extra: Record<string, unknown> = {}) =>
    ({
      id,
      eventId: "new_year",
      zoneId: 2,
      appearance: { design },
      coord: { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 },
      publicWishText: wish,
      createdAt: "2026-12-28T00:00:00.000Z",
      expiresAt: "2027-01-28T00:00:00.000Z",
      displayName: null,
      ...extra,
    }) as unknown as PublicCreation;

  it("IC7 finds an id in zone 2; an ornament appearance, an unknown design or an unknown id gives null", () => {
    const streamed = { 1: [starItem("a", "star_classic_01", "x")], 2: [starItem("b", "star_sparkle_01", "สวัสดีปีใหม่")] };
    expect(findInspectedStar(streamed, "b")).toEqual({ id: "b", appearance: { design: "star_sparkle_01" }, publicWishText: "สวัสดีปีใหม่", displayName: null });
    expect(findInspectedStar({ 2: [starItem("o", "ball_01", "x")] }, "o")).toBeNull();
    expect(findInspectedStar({ 2: [starItem("u", "star_nope_01", "x")] }, "u")).toBeNull();
    expect(findInspectedStar(streamed, "zz")).toBeNull();
  });

  it("IC8 secret keys on a star item never reach the result (invariant C)", () => {
    const leaky = starItem("s1", "star_classic_01", "สวัสดีปีใหม่", {
      ownerToken: "TOKEN-SECRET",
      owner_token: "RAWTOKEN-SECRET",
      owner_token_hash: "HASH-SECRET",
      private_wish_text: "PRIV-SECRET",
    });
    const result = findInspectedStar({ 2: [leaky] }, "s1")!;
    expect(Object.keys(result)).toEqual(["id", "appearance", "publicWishText", "displayName"]);
    const json = JSON.stringify(result);
    for (const v of ["TOKEN-SECRET", "RAWTOKEN-SECRET", "HASH-SECRET", "PRIV-SECRET", "ownerToken", "owner_token", "owner_token_hash", "private_wish_text"]) {
      expect(json).not.toContain(v);
    }
  });

  it("IC9 the new_year thumbnail is the star label and URL; an unknown design gives null", () => {
    expect(inspectDesignThumbnail("new_year", { design: "star_sparkle_01" })).toEqual({
      designId: "star_sparkle_01",
      label: STAR_DESIGN_LABELS.star_sparkle_01,
      url: starDesignThumbnailUrl("star_sparkle_01"),
    });
    expect(inspectDesignThumbnail("new_year", { design: "nope" } as never)).toBeNull();
  });
});
