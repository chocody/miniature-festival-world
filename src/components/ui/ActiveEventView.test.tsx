import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getEventConfig } from "@/config/events";
import { NO_ACTIVE_EVENT_COPY } from "@/config/noActiveEvent.config";
import { ActiveEventView } from "./ActiveEventView";

vi.mock("./FlowRoot", () => ({
  FlowRoot: ({
    eventId,
    chooser,
    countdownTargetAtMs,
  }: {
    eventId: string;
    chooser?: React.ReactNode;
    countdownTargetAtMs?: number;
  }) => (
    <div data-testid="flow-root" data-event={eventId} data-countdown-target={countdownTargetAtMs}>
      {chooser}
    </div>
  ),
}));

afterEach(cleanup);

describe("ActiveEventView", () => {
  it("active → FlowRoot for that event", () => {
    render(<ActiveEventView resolution={{ kind: "active", eventId: "loy_krathong", source: "override" }} />);
    expect(screen.getByTestId("flow-root")).toHaveAttribute("data-event", "loy_krathong");
    expect(screen.queryByTestId("no-active-event")).toBeNull();
  });

  it("MFW-146 AV1 forwards the countdown target to FlowRoot", () => {
    render(
      <ActiveEventView
        resolution={{ kind: "active", eventId: "new_year", source: "override" }}
        countdownTargetAtMs={1798736400000}
      />,
    );
    expect(screen.getByTestId("flow-root")).toHaveAttribute("data-countdown-target", "1798736400000");
  });

  it("none → calm screen with the nearest festival", () => {
    const window = getEventConfig("christmas")!.dateWindows[0];
    render(<ActiveEventView resolution={{ kind: "none", nearest: { eventId: "christmas", window } }} />);
    expect(screen.getByText("คริสต์มาส")).toBeInTheDocument();
    expect(screen.getByText("20–26 ธ.ค. 2026")).toBeInTheDocument();
    expect(screen.queryByTestId("flow-root")).toBeNull();
  });

  it("none without a nearest festival → lead line only", () => {
    render(<ActiveEventView resolution={{ kind: "none", nearest: null }} />);
    expect(screen.getByText(NO_ACTIVE_EVENT_COPY.lead)).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  const chooser = {
    options: [{ eventId: "loy_krathong" as const, nameTh: "ลอยกระทง", name: "Loy Krathong", current: true }],
  };
  const active = { kind: "active", eventId: "loy_krathong", source: "override" } as const;
  const none = { kind: "none", nearest: null } as const;

  it("AV1 no chooser without the prop or with null", () => {
    for (const resolution of [active, none]) {
      const a = render(<ActiveEventView resolution={resolution} />);
      expect(screen.queryByTestId("preview-event-chooser")).toBeNull();
      a.unmount();
      render(<ActiveEventView resolution={resolution} chooser={null} />);
      expect(screen.queryByTestId("preview-event-chooser")).toBeNull();
      cleanup();
    }
  });

  it("AV2 the chooser renders beside the view", () => {
    render(<ActiveEventView resolution={active} chooser={chooser} />);
    expect(screen.getByTestId("flow-root")).toBeInTheDocument();
    expect(screen.getByTestId("preview-event-chooser")).toBeInTheDocument();
    cleanup();
    render(<ActiveEventView resolution={none} chooser={chooser} />);
    expect(screen.getByTestId("no-active-event")).toBeInTheDocument();
    expect(screen.getByTestId("preview-event-chooser")).toBeInTheDocument();
  });
});
