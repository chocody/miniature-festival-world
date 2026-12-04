import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INITIAL_WORLD_STATE, useWorldStore, type WorldState } from "@/store/useWorldStore";
import { ZONE_NAV_COPY } from "@/config/zoneNav.config";
import { ZoneNavigator } from "./ZoneNavigator";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { EventCopyProvider } from "./EventCopyContext";

const pagination = { jumpBy: vi.fn(), retry: vi.fn(async () => "loaded" as const) };
const setWorld = (partial: Partial<WorldState>) => act(() => useWorldStore.setState(partial));
const base: Partial<WorldState> = { eventId: "loy_krathong", zoneStatus: "ready" };

beforeEach(() => {
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.jumpBy.mockClear();
  pagination.retry.mockClear();
});
afterEach(cleanup);

describe("ZoneNavigator", () => {
  it("renders nothing without an event", () => {
    const { container } = render(<ZoneNavigator pagination={pagination} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("1 of 1 (MFW-83): nothing visible, no buttons; the nav is hidden but keeps the data attributes", () => {
    setWorld({ ...base, currentZoneId: 1, zoneCount: 1 });
    const { container } = render(<ZoneNavigator pagination={pagination} />);
    expect(screen.queryByRole("button")).toBeNull();
    const nav = container.querySelector("nav")!;
    expect(nav).toHaveAttribute("hidden");
    expect(nav).toHaveAttribute("data-zone-id", "1");
    expect(nav).toHaveTextContent("");
  });

  it("MFW-83: the zone label is gone: no visible text says คุ้งน้ำ in any state", () => {
    setWorld({ ...base, currentZoneId: 2, zoneCount: 3 });
    const { container, unmount } = render(<ZoneNavigator pagination={pagination} />);
    expect(container.textContent).not.toContain("คุ้งน้ำ");
    expect(container.textContent).not.toMatch(/\bจาก\b|ที่ \d/);
    unmount();
    for (const state of [
      { zoneStatus: "loading", currentZoneId: null, zoneCount: null },
      { zoneStatus: "error", currentZoneId: 1, zoneCount: 1 },
    ] as const) {
      setWorld({ eventId: "loy_krathong", ...state });
      const r = render(<ZoneNavigator pagination={pagination} />);
      expect(r.container.textContent).not.toContain("คุ้งน้ำ");
      r.unmount();
    }
    for (const copy of [ZONE_NAV_COPY.loading, ZONE_NAV_COPY.error, ZONE_NAV_COPY.retry]) expect(copy).not.toContain("คุ้งน้ำ");
  });

  it("2 of 3: both buttons travel one stretch (MFW-58: jumpBy, not loadZone)", () => {
    setWorld({ ...base, currentZoneId: 2, zoneCount: 3 });
    render(<ZoneNavigator pagination={pagination} />);
    fireEvent.click(screen.getByRole("button", { name: /คุ้งน้ำก่อนหน้า/ }));
    expect(pagination.jumpBy).toHaveBeenLastCalledWith(-1);
    fireEvent.click(screen.getByRole("button", { name: /คุ้งน้ำถัดไป/ }));
    expect(pagination.jumpBy).toHaveBeenLastCalledWith(1);
    expect(pagination.jumpBy).toHaveBeenCalledTimes(2);
  });

  it("zone buttons are icon buttons named by the copy (MFW-55)", () => {
    setWorld({ ...base, currentZoneId: 2, zoneCount: 3 });
    render(<ZoneNavigator pagination={pagination} />);
    const up = screen.getByRole("button", { name: ZONE_NAV_COPY.upstream });
    const down = screen.getByRole("button", { name: ZONE_NAV_COPY.downstream });
    expect(up).toHaveAttribute("aria-label", ZONE_NAV_COPY.upstream);
    expect(down).toHaveAttribute("aria-label", ZONE_NAV_COPY.downstream);
    expect(up.querySelector('[aria-hidden="true"]')).toHaveTextContent("‹");
    expect(down.querySelector('[aria-hidden="true"]')).toHaveTextContent("›");
    expect(screen.getAllByRole("button")).toEqual([up, down]);
  });

  it("edges wrap (MFW-58): at zone 3 of 3 next exists (→ zone 1), at zone 1 of 3 previous exists", () => {
    setWorld({ ...base, currentZoneId: 3, zoneCount: 3 });
    const { unmount } = render(<ZoneNavigator pagination={pagination} />);
    expect(screen.getByRole("button", { name: /คุ้งน้ำก่อนหน้า/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /คุ้งน้ำถัดไป/ }));
    expect(pagination.jumpBy).toHaveBeenLastCalledWith(1);
    unmount();
    setWorld({ ...base, currentZoneId: 1, zoneCount: 3 });
    render(<ZoneNavigator pagination={pagination} />);
    expect(screen.getByRole("button", { name: /คุ้งน้ำก่อนหน้า/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /คุ้งน้ำถัดไป/ })).toBeInTheDocument();
  });

  it("is a live position indicator: data-zone-id and data-stretch-index follow the store (MFW-58)", () => {
    setWorld({ ...base, currentZoneId: 3, zoneCount: 3, currentStretchIndex: 0 });
    render(<ZoneNavigator pagination={pagination} />);
    expect(screen.getByTestId("zone-navigator")).toHaveAttribute("data-zone-id", "3");
    setWorld({ currentZoneId: 1, currentStretchIndex: 1 });
    expect(screen.getByTestId("zone-navigator")).toHaveAttribute("data-zone-id", "1");
    expect(screen.getByTestId("zone-navigator")).toHaveAttribute("data-stretch-index", "1");
  });

  it("loading text without buttons", () => {
    setWorld({ eventId: "loy_krathong", zoneStatus: "loading", currentZoneId: null, zoneCount: null });
    render(<ZoneNavigator pagination={pagination} />);
    expect(screen.getByText(ZONE_NAV_COPY.loading)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("error text with a wired retry", () => {
    setWorld({ eventId: "loy_krathong", zoneStatus: "error", currentZoneId: 1, zoneCount: 1 });
    render(<ZoneNavigator pagination={pagination} />);
    expect(screen.getByText(ZONE_NAV_COPY.error)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ZONE_NAV_COPY.retry }));
    expect(pagination.retry).toHaveBeenCalledTimes(1);
  });

  it("exposes data attributes", () => {
    setWorld({ ...base, currentZoneId: 2, zoneCount: 3, zoneItems: [{ id: "a" }, { id: "b" }] as never });
    render(<ZoneNavigator pagination={pagination} />);
    const nav = screen.getByTestId("zone-navigator");
    expect(nav).toHaveAttribute("data-zone-id", "2");
    expect(nav).toHaveAttribute("data-zone-count", "3");
    expect(nav).toHaveAttribute("data-zone-status", "ready");
    expect(nav).toHaveAttribute("data-zone-item-count", "2");
  });

  it("uses no animation classes", () => {
    setWorld({ ...base, currentZoneId: 2, zoneCount: 3 });
    const { container } = render(<ZoneNavigator pagination={pagination} />);
    expect(container.innerHTML).not.toMatch(/animate-|transition/);
  });

  describe("vertical variant (MFW-110)", () => {
    const c = CHRISTMAS_COPY.zoneNav;
    const vbase: Partial<WorldState> = { eventId: "christmas", zoneStatus: "ready" };
    const renderXmas = () =>
      render(
        <EventCopyProvider eventId="christmas">
          <ZoneNavigator pagination={pagination} />
        </EventCopyProvider>,
      );
    const upBtn = () => screen.getByRole("button", { name: c.vertical!.up });
    const downBtn = () => screen.getByRole("button", { name: c.vertical!.down });

    it("ZV1 zone 5 of 12: up and down buttons, the glyphs, the vertical nav with a meter", () => {
      setWorld({ ...vbase, currentZoneId: 5, zoneCount: 12 });
      const { container } = renderXmas();
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toHaveAccessibleName(c.vertical!.up);
      expect(buttons[1]).toHaveAccessibleName(c.vertical!.down);
      expect(buttons[0].querySelector('span[aria-hidden="true"]')).toHaveTextContent("▲");
      expect(buttons[1].querySelector('span[aria-hidden="true"]')).toHaveTextContent("▼");
      expect(screen.queryByRole("button", { name: c.upstream })).toBeNull();
      expect(screen.queryByRole("button", { name: c.downstream })).toBeNull();
      const nav = screen.getByRole("navigation", { name: c.navLabel });
      expect(nav).toHaveAttribute("data-nav-variant", "vertical");
      expect(nav).toHaveAttribute("data-zone-id", "5");
      expect(nav).toHaveAttribute("data-zone-count", "12");
      expect(nav.querySelector('[role="meter"]')).not.toBeNull();
      expect(container.querySelectorAll("nav")).toHaveLength(1);
    });

    it("ZV2 up calls jumpBy(-1), down calls jumpBy(1)", () => {
      setWorld({ ...vbase, currentZoneId: 5, zoneCount: 12 });
      renderXmas();
      fireEvent.click(upBtn());
      expect(pagination.jumpBy).toHaveBeenLastCalledWith(-1);
      fireEvent.click(downBtn());
      expect(pagination.jumpBy).toHaveBeenLastCalledWith(1);
      expect(pagination.jumpBy).toHaveBeenCalledTimes(2);
    });

    it("ZV3 the ends disable (no wrap); a stale zoneCount does not shrink N", () => {
      setWorld({ ...vbase, currentZoneId: 1, zoneCount: 12 });
      const first = renderXmas();
      expect(upBtn()).toBeDisabled();
      expect(downBtn()).toBeEnabled();
      fireEvent.click(upBtn());
      expect(pagination.jumpBy).not.toHaveBeenCalled();
      first.unmount();
      setWorld({ ...vbase, currentZoneId: 12, zoneCount: 12 });
      const second = renderXmas();
      expect(downBtn()).toBeDisabled();
      expect(upBtn()).toBeEnabled();
      second.unmount();
      setWorld({ ...vbase, currentZoneId: 12, zoneCount: 3 });
      renderXmas();
      expect(downBtn()).toBeDisabled();
    });

    it("ZV4 one band: the nav is hidden, no button, no meter", () => {
      setWorld({ ...vbase, currentZoneId: 1, zoneCount: 1 });
      const { container } = renderXmas();
      const nav = container.querySelector("nav")!;
      expect(nav).toHaveAttribute("hidden");
      expect(nav).toHaveAttribute("data-zone-count", "1");
      expect(nav).toHaveTextContent("");
      expect(screen.queryByRole("button")).toBeNull();
      expect(container.querySelector('[role="meter"]')).toBeNull();
    });

    it("ZV5 the travel lock disables both buttons and keeps the meter", () => {
      setWorld({ ...vbase, currentZoneId: 5, zoneCount: 12, verticalTravelLocked: true });
      const { container } = renderXmas();
      expect(upBtn()).toBeDisabled();
      expect(downBtn()).toBeDisabled();
      expect(screen.getByRole("navigation", { name: c.navLabel })).toHaveAttribute("data-travel-locked", "true");
      expect(container.querySelector('[role="meter"]')).not.toBeNull();
      fireEvent.click(upBtn());
      fireEvent.click(downBtn());
      expect(pagination.jumpBy).not.toHaveBeenCalled();
      setWorld({ verticalTravelLocked: false });
      expect(upBtn()).toBeEnabled();
      expect(downBtn()).toBeEnabled();
    });

    it("ZV6 loading and error texts; retry calls pagination.retry", () => {
      setWorld({ ...vbase, zoneStatus: "loading", currentZoneId: null, zoneCount: null });
      const first = renderXmas();
      expect(screen.getByText(c.loading)).toBeInTheDocument();
      expect(screen.queryByRole("button")).toBeNull();
      expect(first.container.querySelector("nav")).not.toHaveAttribute("hidden");
      first.unmount();
      setWorld({ ...vbase, zoneStatus: "error", currentZoneId: null, zoneCount: null });
      renderXmas();
      expect(screen.getByText(c.error)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: c.retry }));
      expect(pagination.retry).toHaveBeenCalledTimes(1);
    });

    it("ZV7 Loy keeps the ring navigator: arrows, no variant attribute, no meter", () => {
      setWorld({ ...base, currentZoneId: 2, zoneCount: 3 });
      const { container } = render(<ZoneNavigator pagination={pagination} />);
      expect(screen.getAllByRole("button")).toHaveLength(2);
      expect(screen.getByRole("button", { name: ZONE_NAV_COPY.upstream })).toBeInTheDocument();
      expect(container.querySelector("nav")).not.toHaveAttribute("data-nav-variant");
      expect(container.querySelector('[role="meter"]')).toBeNull();
    });

    it("ZV9 touch-target classes and no animation", () => {
      setWorld({ ...vbase, currentZoneId: 5, zoneCount: 12 });
      const { container } = renderXmas();
      for (const b of screen.getAllByRole("button")) {
        expect(b.className).toContain("min-h-11");
        expect(b.className).toContain("min-w-11");
      }
      expect(container.innerHTML).not.toMatch(/animate-|transition/);
    });
  });
});
