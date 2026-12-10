import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import type { MyCreationEntry } from "@/services/auth/myCreationsVault";
import { useDeviceStore } from "@/store/useDeviceStore";
import { INITIAL_WORLD_STATE, useWorldStore, type WorldState } from "@/store/useWorldStore";
import { BandGauge } from "./BandGauge";
import { EventCopyProvider } from "./EventCopyContext";

const entry = (zoneId: number): MyCreationEntry => ({
  id: `00000000-0000-4000-8000-${String(zoneId).padStart(12, "0")}`,
  eventId: "christmas",
  zoneId,
  createdAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
});
function makeVault(zones: number[]) {
  let listener: () => void = () => {};
  const vault = {
    list: vi.fn(() => zones.map(entry)),
    subscribe: vi.fn((l: () => void) => {
      listener = l;
      return () => {};
    }),
  };
  return { vault, fire: () => listener() };
}
const setWorld = (p: Partial<WorldState>) => act(() => useWorldStore.setState(p));
const renderGauge = (vault: ReturnType<typeof makeVault>["vault"]) =>
  render(
    <EventCopyProvider eventId="christmas">
      <BandGauge vault={vault} />
    </EventCopyProvider>,
  );
const topOf = (el: HTMLElement) => parseFloat(el.style.top);

beforeEach(() => {
  useWorldStore.setState({ ...INITIAL_WORLD_STATE, eventId: "christmas", zoneStatus: "ready", currentZoneId: 5, zoneCount: 12 }, true);
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});
afterEach(cleanup);

describe("BandGauge (MFW-110)", () => {
  it("BGR1 position and own-band marks", () => {
    const { vault } = makeVault([3, 9]);
    renderGauge(vault);
    const meter = screen.getByRole("meter", { name: CHRISTMAS_COPY.zoneNav.navLabel });
    expect(meter).toHaveAttribute("aria-valuemin", "1");
    expect(meter).toHaveAttribute("aria-valuemax", "12");
    expect(meter).toHaveAttribute("aria-valuenow", "5");
    expect(meter).toHaveAttribute("data-owned-bands", "3,9");
    const marks = screen.getAllByTestId("band-gauge-mark");
    expect(marks.map((m) => m.getAttribute("data-band"))).toEqual(["3", "9"]);
    expect(topOf(marks[0])).toBeCloseTo((2 / 11) * 100, 2);
    expect(topOf(marks[1])).toBeCloseTo((8 / 11) * 100, 2);
    expect(topOf(screen.getByTestId("band-gauge-thumb"))).toBeCloseTo((4 / 11) * 100, 2);
  });

  it("BGR2 no owned bands", () => {
    renderGauge(makeVault([]).vault);
    expect(screen.queryAllByTestId("band-gauge-mark")).toHaveLength(0);
    expect(screen.getByRole("meter")).toHaveAttribute("data-owned-bands", "");
  });

  it("BGR3 one band renders nothing", () => {
    setWorld({ zoneCount: 1, currentZoneId: 1 });
    const { container } = renderGauge(makeVault([]).vault);
    expect(container).toBeEmptyDOMElement();
  });

  it("BGR4 a vault write adds a mark", () => {
    const { vault, fire } = makeVault([]);
    renderGauge(vault);
    vault.list.mockReturnValue([entry(7)]);
    act(() => fire());
    expect(screen.getByTestId("band-gauge-mark")).toHaveAttribute("data-band", "7");
  });

  it("BGR5 privacy: only band numbers reach the DOM", () => {
    const { vault } = makeVault([3, 9]);
    const { container } = renderGauge(vault);
    for (const e of [entry(3), entry(9)]) {
      expect(container.innerHTML).not.toContain(e.id);
      expect(container.innerHTML).not.toContain(e.createdAt);
      expect(container.innerHTML).not.toContain(e.expiresAt);
    }
  });

  it("BGR6 reduced motion: same markup, no animation, nothing tabbable", () => {
    const html: string[] = [];
    for (const reducedMotion of [true, false]) {
      useDeviceStore.setState({ reducedMotion });
      const { container, unmount } = renderGauge(makeVault([3, 9]).vault);
      html.push(container.innerHTML);
      expect(container.innerHTML).not.toMatch(/transition|animate-/);
      expect(container.querySelector("button, a, [tabindex]")).toBeNull();
      unmount();
    }
    expect(html[0]).toBe(html[1]);
  });
});
