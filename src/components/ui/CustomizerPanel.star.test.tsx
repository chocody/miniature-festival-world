import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STAR_DESIGN_LABELS } from "@/config/customizer.config";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { starDesignThumbnailUrl } from "@/config/starModels.config";
import type { CustomizeViewControl } from "@/core/interaction";
import { useBuilderStore } from "@/store/useBuilderStore";
import { CustomizerPanel } from "./CustomizerPanel";
import { EventCopyProvider } from "./EventCopyContext";

afterEach(cleanup);
beforeEach(() => {
  useBuilderStore.setState(useBuilderStore.getInitialState(), true);
});

function setup(withView = true) {
  const handle = { rotate: vi.fn(), zoom: vi.fn() };
  const ref = { current: handle as CustomizeViewControl | null };
  const utils = render(
    <EventCopyProvider eventId="new_year">
      <CustomizerPanel eventId="new_year" onDone={vi.fn()} onCancel={vi.fn()} viewControlRef={withView ? ref : null} />
    </EventCopyProvider>,
  );
  return { ...utils, handle };
}

const btn = (name: string) => screen.getByRole("button", { name });
const group = () => screen.getByRole("group", { name: NEW_YEAR_COPY.customizer.designGroupLabel });

describe("CustomizerPanel stars (MFW-140)", () => {
  it("CP1 lists the three star thumbnails, no text, no tabs", () => {
    setup();
    const buttons = within(group()).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("data-design-id"))).toEqual([...STAR_DESIGN_IDS]);
    buttons.forEach((b, i) => {
      const id = STAR_DESIGN_IDS[i];
      expect(b).toHaveAttribute("aria-label", STAR_DESIGN_LABELS[id]);
      expect(b.textContent).toBe("");
      const span = b.querySelector("span") as HTMLElement;
      expect(span).toHaveAttribute("aria-hidden", "true");
      expect(span.style.backgroundImage).toContain(starDesignThumbnailUrl(id));
    });
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("CP2 the classic is pressed by default; choosing the sparkle stores {design: star_sparkle_01}", () => {
    setup();
    expect(btn("ดาวคลาสสิก")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn("ดาวประกาย"));
    const state = useBuilderStore.getState();
    expect(state.starAppearance).toEqual({ design: "star_sparkle_01" });
    expect(state.appearance).toBeNull();
    expect(state.ornamentAppearance).toBeNull();
    expect(btn("ดาวประกาย")).toHaveAttribute("aria-pressed", "true");
    expect(btn("ดาวคลาสสิก")).toHaveAttribute("aria-pressed", "false");
  });

  it("CP3 choosing the pressed tile keeps the state reference", () => {
    setup();
    fireEvent.click(btn("ดาวประกาย"));
    const first = useBuilderStore.getState().starAppearance;
    fireEvent.click(btn("ดาวประกาย"));
    expect(useBuilderStore.getState().starAppearance).toBe(first);
  });

  it("CP4 three tiles keep the 44 px target and the 48 px thumbnail", () => {
    setup();
    const tiles = within(group()).getAllByRole("button");
    expect(tiles).toHaveLength(3);
    for (const b of tiles) {
      expect(b.className).toContain("min-h-11");
      expect(b.className).toContain("min-w-11");
      expect(b.querySelector("span")!.className).toContain("size-12");
    }
  });

  it("CP5 rotate and zoom call the handle; without a view control there is no view group or hint", () => {
    const { handle, unmount } = setup();
    fireEvent.click(btn(NEW_YEAR_COPY.customizer.rotateRight));
    fireEvent.click(btn(NEW_YEAR_COPY.customizer.rotateLeft));
    fireEvent.click(btn(NEW_YEAR_COPY.customizer.zoomIn));
    fireEvent.click(btn(NEW_YEAR_COPY.customizer.zoomOut));
    expect(handle.rotate).toHaveBeenNthCalledWith(1, 1);
    expect(handle.rotate).toHaveBeenNthCalledWith(2, -1);
    expect(handle.zoom).toHaveBeenNthCalledWith(1, 1);
    expect(handle.zoom).toHaveBeenNthCalledWith(2, -1);
    unmount();
    setup(false);
    expect(screen.queryByRole("group", { name: NEW_YEAR_COPY.customizer.viewGroupLabel })).toBeNull();
    expect(screen.queryByText(NEW_YEAR_COPY.customizer.gestureHint)).toBeNull();
  });
});
