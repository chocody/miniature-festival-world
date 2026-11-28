import { describe, expect, it } from "vitest";
import { KRATHONG_DESIGN_LABELS, ORNAMENT_DESIGN_LABELS } from "./customizer.config";
import { getDesignPicker } from "./designPicker.config";
import { KRATHONG_DESIGN_IDS, krathongDesignThumbnailUrl } from "./krathongDesigns.config";
import { ORNAMENT_DESIGN_IDS } from "./ornamentDesigns.config";
import { ornamentDesignThumbnailUrl } from "./ornamentModels.config";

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
    expect(getDesignPicker("new_year")).toBeNull();
    expect(getDesignPicker("chinese_new_year")).toBeNull();
    expect(getDesignPicker(null)).toBeNull();
  });

  it("DR4 an unknown design throws", () => {
    const picker = getDesignPicker("christmas")!;
    expect(() => picker.label("naga_01")).toThrow("unknown design: naga_01");
    expect(() => picker.thumbnailUrl("x")).toThrow("unknown design: x");
  });
});
