import { describe, expect, it } from "vitest";
import { EVENT_FEATURE_FLAGS } from "@/config/featureFlags.config";
import { listPreviewChooserOptions } from "./previewChooser";

describe("listPreviewChooserOptions", () => {
  it("PV1 lists the enabled events with the current one marked", () => {
    const o = listPreviewChooserOptions("christmas");
    expect(o.map((x) => x.eventId)).toEqual(["loy_krathong", "christmas"]);
    expect(o.map((x) => x.nameTh)).toEqual(["ลอยกระทง", "คริสต์มาส"]);
    expect(o.map((x) => x.current)).toEqual([false, true]);
    expect(listPreviewChooserOptions(null).every((x) => !x.current)).toBe(true);
  });

  it("PV2 follows the flags in roadmap order", () => {
    const withNewYear = listPreviewChooserOptions(null, undefined, { ...EVENT_FEATURE_FLAGS, new_year: true });
    expect(withNewYear.map((x) => x.eventId)).toEqual(["loy_krathong", "christmas", "new_year"]);
    const none = Object.fromEntries(Object.keys(EVENT_FEATURE_FLAGS).map((k) => [k, false])) as typeof EVENT_FEATURE_FLAGS;
    expect(listPreviewChooserOptions(null, undefined, none)).toEqual([]);
  });
});
