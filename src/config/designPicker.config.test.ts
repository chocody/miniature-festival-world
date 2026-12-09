import { describe, expect, it } from "vitest";
import { KRATHONG_DESIGN_LABELS, ORNAMENT_DESIGN_LABELS, STAR_DESIGN_LABELS } from "./customizer.config";
import { getDesignPicker } from "./designPicker.config";
import { KRATHONG_DESIGN_IDS, krathongDesignThumbnailUrl } from "./krathongDesigns.config";
import { ORNAMENT_DESIGN_IDS } from "./ornamentDesigns.config";
import { ornamentDesignThumbnailUrl } from "./ornamentModels.config";
import { STAR_DESIGN_IDS } from "./starDesigns.config";
import { starDesignThumbnailUrl } from "./starModels.config";

describe("getDesignPicker (MFW-106)", () => {
  it("DR1 loy_krathong lists the five krathong designs", () => {
    const picker = getDesignPicker("loy_krathong")!;
    expect(picker.ids).toEqual([...KRATHONG_DESIGN_IDS]);
    for (const id of KRATHONG_DESIGN_IDS) {
      expect(picker.label(id)).toBe(KRATHONG_DESIGN_LABELS[id]);
      expect(picker.thumbnailUrl(id)).toBe(krathongDesignThumbnailUrl(id));
    }
  });

  it("DR2 christmas lists the six ornaments with distinct labels", () => {
    const picker = getDesignPicker("christmas")!;
    expect(picker.ids).toEqual(["ball_01", "star_01", "bow_01", "bell_01", "stocking_01", "gift_01"]);
    expect(picker.ids).toEqual([...ORNAMENT_DESIGN_IDS]);
    expect(picker.thumbnailUrl("stocking_01")).toBe("/ui/ornament-designs/stocking_01.png");
    const labels = picker.ids.map((id) => picker.label(id));
    for (const id of ORNAMENT_DESIGN_IDS) {
      expect(picker.label(id)).toBe(ORNAMENT_DESIGN_LABELS[id]);
      expect(picker.thumbnailUrl(id)).toBe(ornamentDesignThumbnailUrl(id));
    }
    expect(labels).toHaveLength(6);
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(6);
  });

  it("DR3 events without a picker give null", () => {
    expect(getDesignPicker("chinese_new_year")).toBeNull();
    expect(getDesignPicker(null)).toBeNull();
  });

  it("DR4 an unknown design throws", () => {
    const picker = getDesignPicker("christmas")!;
    expect(() => picker.label("naga_01")).toThrow("unknown design: naga_01");
    expect(() => picker.thumbnailUrl("x")).toThrow("unknown design: x");
  });
});

describe("getDesignPicker new_year (MFW-140)", () => {
  it("DP1 lists the three stars in registry order with distinct labels and thumbnails", () => {
    const picker = getDesignPicker("new_year")!;
    expect(picker.ids).toEqual([...STAR_DESIGN_IDS]);
    const labels = picker.ids.map((id) => picker.label(id));
    for (const id of STAR_DESIGN_IDS) {
      expect(picker.label(id)).toBe(STAR_DESIGN_LABELS[id]);
      expect(picker.thumbnailUrl(id)).toBe(starDesignThumbnailUrl(id));
    }
    expect(labels.every((l) => l.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(3);
    expect(picker.thumbnailUrl("star_sparkle_01")).toBe("/ui/star-designs/star_sparkle_01.png");
  });

  it("DP2 unknown ids throw; stubs and no event have no picker; the other pickers are unchanged", () => {
    const picker = getDesignPicker("new_year")!;
    expect(() => picker.label("ball_01")).toThrow("unknown design: ball_01");
    expect(() => picker.thumbnailUrl("nope")).toThrow("unknown design: nope");
    expect(getDesignPicker("chinese_new_year")).toBeNull();
    expect(getDesignPicker(null)).toBeNull();
    expect(getDesignPicker("loy_krathong")!.ids).toEqual([...KRATHONG_DESIGN_IDS]);
    expect(getDesignPicker("christmas")!.ids).toEqual([...ORNAMENT_DESIGN_IDS]);
  });
});
