import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PREVIEW_EVENT_CHOOSER_COPY } from "@/config/previewEventChooser.config";
import type { PreviewChooserModel } from "@/core/events/previewChooser";
import { PreviewEventChooser } from "./PreviewEventChooser";

afterEach(cleanup);

const model: PreviewChooserModel = {
  options: [
    { eventId: "loy_krathong", nameTh: "ลอยกระทง", name: "Loy Krathong", current: true },
    { eventId: "christmas", nameTh: "คริสต์มาส", name: "Christmas", current: false },
  ],
};

describe("PreviewEventChooser", () => {
  it("PC1 a details with a GET form of submit buttons", () => {
    const { container } = render(<PreviewEventChooser chooser={model} />);
    const details = container.querySelector('details[data-testid="preview-event-chooser"]')!;
    const summary = details.querySelector("summary")!;
    expect(summary.textContent).toBe(PREVIEW_EVENT_CHOOSER_COPY.summary);
    expect(summary.getAttribute("aria-label")).toBe(PREVIEW_EVENT_CHOOSER_COPY.summaryLabel);
    const form = details.querySelector("form")!;
    expect(form.getAttribute("action")!.endsWith("/")).toBe(true);
    expect(form.getAttribute("method")).toBe("get");
    const buttons = [...form.querySelectorAll("button")];
    expect(buttons.map((b) => [b.type, b.name, b.value, b.textContent])).toEqual([
      ["submit", "event", "loy_krathong", "ลอยกระทง"],
      ["submit", "event", "christmas", "คริสต์มาส"],
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-current"))).toEqual(["true", null]);
  });

  it("PC2 44 px targets and no primary-action emphasis", () => {
    const { container } = render(<PreviewEventChooser chooser={model} />);
    for (const el of [container.querySelector("summary")!, ...container.querySelectorAll("button")]) {
      expect(el.classList.contains("min-h-11")).toBe(true);
      expect(el.classList.contains("min-w-11")).toBe(true);
    }
    expect(container.querySelector("[data-ui-emphasis]")).toBeNull();
  });

  it("PC4 (MFW-174) the chip keeps its side padding small: with it the chip ends before the zone navigator beside it", () => {
    const { container } = render(<PreviewEventChooser chooser={model} />);
    expect(container.querySelector("summary")!.classList.contains("px-1")).toBe(true);
  });

  it("PC3 renders nothing without options", () => {
    const { container } = render(<PreviewEventChooser chooser={{ options: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
