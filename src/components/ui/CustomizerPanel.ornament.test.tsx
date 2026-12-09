import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMIZER_COPY, DESIGN_PICKER_REGULAR_MAX_TILES, KRATHONG_DESIGN_LABELS, ORNAMENT_DESIGN_LABELS } from "@/config/customizer.config";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { KRATHONG_DESIGN_IDS } from "@/config/krathongDesigns.config";
import { ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import { ornamentDesignThumbnailUrl } from "@/config/ornamentModels.config";
import type { FestivalEventId } from "@/config/events";
import type { CustomizeViewControl } from "@/core/interaction";
import { useBuilderStore } from "@/store/useBuilderStore";
import { CustomizerPanel } from "./CustomizerPanel";
import { EventCopyProvider } from "./EventCopyContext";

afterEach(cleanup);
beforeEach(() => {
  useBuilderStore.setState(useBuilderStore.getInitialState(), true);
});

function setup(eventId: FestivalEventId | null = "christmas", withView = true) {
  const handle = { rotate: vi.fn(), zoom: vi.fn() };
  const ref = { current: handle as CustomizeViewControl | null };
  const utils = render(
    <EventCopyProvider eventId={eventId === "christmas" ? "christmas" : "loy_krathong"}>
      <CustomizerPanel eventId={eventId} onDone={vi.fn()} onCancel={vi.fn()} viewControlRef={withView ? ref : null} />
    </EventCopyProvider>,
  );
  return { ...utils, handle };
}

const btn = (name: string) => screen.getByRole("button", { name });
const group = () => screen.getByRole("group", { name: CHRISTMAS_COPY.customizer.designGroupLabel });

describe("CustomizerPanel ornaments (MFW-106)", () => {
  it("OP1 lists the six ornament thumbnails, no text, no tabs", () => {
    setup();
    const buttons = within(group()).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("data-design-id"))).toEqual([...ORNAMENT_DESIGN_IDS]);
    buttons.forEach((b, i) => {
      const id = ORNAMENT_DESIGN_IDS[i];
      expect(b).toHaveAttribute("aria-label", ORNAMENT_DESIGN_LABELS[id]);
      expect(b.textContent).toBe("");
      const span = b.querySelector("span") as HTMLElement;
      expect(span).toHaveAttribute("aria-hidden", "true");
      expect(span.style.backgroundImage).toContain(ornamentDesignThumbnailUrl(id));
    });
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("OP2 the default is pressed; choosing the stocking stores it", () => {
    setup();
    expect(btn("ลูกบอล")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn("ถุงเท้า"));
    const state = useBuilderStore.getState();
    expect(state.ornamentAppearance).toEqual({ design: "stocking_01" });
    expect(state.appearance).toBeNull();
    expect(btn("ถุงเท้า")).toHaveAttribute("aria-pressed", "true");
    expect(btn("ลูกบอล")).toHaveAttribute("aria-pressed", "false");
  });

  it("OP3 choosing the pressed tile keeps the state reference", () => {
    setup();
    fireEvent.click(btn("ถุงเท้า"));
    const first = useBuilderStore.getState().ornamentAppearance;
    fireEvent.click(btn("ถุงเท้า"));
    expect(useBuilderStore.getState().ornamentAppearance).toBe(first);
  });

  it("OP4 without a view control there are still six tiles but no view group or hint", () => {
    setup("christmas", false);
    expect(within(group()).getAllByRole("button")).toHaveLength(6);
    expect(screen.queryByRole("group", { name: CHRISTMAS_COPY.customizer.viewGroupLabel })).toBeNull();
    expect(screen.queryByText(CHRISTMAS_COPY.customizer.gestureHint)).toBeNull();
  });

  it("OP5 six tiles use the 36 px thumbnail and keep the 44 px target; the five Loy tiles keep 48 px", () => {
    expect(ORNAMENT_DESIGN_IDS.length).toBeGreaterThan(DESIGN_PICKER_REGULAR_MAX_TILES);
    const a = setup();
    for (const b of within(group()).getAllByRole("button")) {
      expect(b.className).toContain("min-h-11");
      expect(b.querySelector("span")!.className).toContain("size-9");
    }
    a.unmount();
    setup("loy_krathong");
    const loy = within(screen.getByRole("group", { name: CUSTOMIZER_COPY.designGroupLabel })).getAllByRole("button");
    expect(loy).toHaveLength(KRATHONG_DESIGN_IDS.length);
    expect(KRATHONG_DESIGN_LABELS[KRATHONG_DESIGN_IDS[0]]).toBe(loy[0].getAttribute("aria-label"));
    for (const b of loy) expect(b.querySelector("span")!.className).toContain("size-12");
  });

  it("OP6 no event or a stub event has no design group", () => {
    for (const id of [null, "chinese_new_year"] as const) {
      const { unmount } = setup(id);
      expect(document.querySelector("[data-design-id]")).toBeNull();
      unmount();
    }
  });

  it("OP7 rotate and zoom buttons call the handle", () => {
    const { handle } = setup();
    fireEvent.click(btn("หมุนขวา"));
    fireEvent.click(btn("ซูมออก"));
    expect(handle.rotate).toHaveBeenCalledWith(1);
    expect(handle.zoom).toHaveBeenCalledWith(-1);
  });
});
