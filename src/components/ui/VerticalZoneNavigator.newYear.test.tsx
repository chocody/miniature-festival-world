import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { createMyCreationsVault } from "@/services/auth/myCreationsVault";
import { INITIAL_WORLD_STATE, useWorldStore, type WorldState } from "@/store/useWorldStore";
import { EventCopyProvider } from "./EventCopyContext";
import { ZoneNavigator } from "./ZoneNavigator";

/* MFW-144 (17.19): the 16.24 vertical navigator and gauge run for new_year: ▲ toward older constellations, ▼ toward the newest. */

const pagination = { jumpBy: vi.fn(), retry: vi.fn(async () => "loaded" as const) };
const setWorld = (partial: Partial<WorldState>) => act(() => useWorldStore.setState(partial));
const c = NEW_YEAR_COPY.zoneNav;
const base: Partial<WorldState> = { eventId: "new_year", zoneStatus: "ready" };
const renderNav = () =>
  render(
    <EventCopyProvider eventId="new_year">
      <ZoneNavigator pagination={pagination} />
    </EventCopyProvider>,
  );
const up = () => screen.getByRole("button", { name: c.vertical!.up });
const down = () => screen.getByRole("button", { name: c.vertical!.down });

function entry(eventId: "new_year" | "christmas", zoneId: number) {
  const id = `00000000-0000-4000-8000-${String(zoneId).padStart(11, "0")}${eventId === "new_year" ? "1" : "2"}`;
  const now = Date.now();
  return { id, eventId, zoneId, createdAt: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString() };
}

beforeEach(() => {
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.jumpBy.mockClear();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("vertical zone navigator for new_year (MFW-144)", () => {
  it("VZN1 zone 6 of 6: the vertical variant; up enabled, down disabled; up calls jumpBy(-1)", () => {
    setWorld({ ...base, currentZoneId: 6, zoneCount: 6 });
    renderNav();
    expect(screen.getByRole("navigation", { name: c.navLabel })).toHaveAttribute("data-nav-variant", "vertical");
    expect(up()).toBeEnabled();
    expect(down()).toBeDisabled();
    fireEvent.click(up());
    expect(pagination.jumpBy).toHaveBeenCalledTimes(1);
    expect(pagination.jumpBy).toHaveBeenLastCalledWith(-1);
  });

  it("VZN2 zone 1 of 6: up disabled; down calls jumpBy(1)", () => {
    setWorld({ ...base, currentZoneId: 1, zoneCount: 6 });
    renderNav();
    expect(up()).toBeDisabled();
    fireEvent.click(down());
    expect(pagination.jumpBy).toHaveBeenCalledTimes(1);
    expect(pagination.jumpBy).toHaveBeenLastCalledWith(1);
  });

  it("VZN3 one zone: the nav is hidden, with no buttons and no gauge", () => {
    setWorld({ ...base, currentZoneId: 1, zoneCount: 1 });
    const { container } = renderNav();
    expect(container.querySelector("nav")).toHaveAttribute("hidden");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.queryByTestId("band-gauge")).toBeNull();
  });

  it("VZN4 own new_year entries in zones 2 and 4 (and a christmas one in zone 3) mark bands 2 and 4", () => {
    const vault = createMyCreationsVault({ storage: window.localStorage });
    const now = Date.now();
    for (const e of [entry("new_year", 2), entry("new_year", 4), entry("christmas", 3)]) expect(vault.record(e, now).recorded).toBe(true);
    setWorld({ ...base, currentZoneId: 6, zoneCount: 6 });
    renderNav();
    expect(screen.getByRole("meter")).toHaveAttribute("data-owned-bands", "2,4");
  });
});
