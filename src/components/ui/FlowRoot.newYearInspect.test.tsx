import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { DISPLAY_NAME_FALLBACK } from "@/config/wish.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { registerOwnedCreationPredicate } from "@/services/auth/ownedCreationHint";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

/* MFW-145: FlowRoot maps the Christmas inspect hook to the New Year chunk's star prop, and ดูท้องฟ้า returns to the world. */

const zones = vi.hoisted(() => ({
  enterWorld: vi.fn(async () => "loaded"),
  leaveWorld: vi.fn(),
  loadZone: vi.fn(async () => "loaded"),
  retry: vi.fn(async () => "loaded"),
  setStreamRadius: vi.fn(),
  jumpBy: vi.fn(),
  setCurrentStretch: vi.fn(),
  registerTravelDriver: vi.fn(() => () => {}),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones, loadZone: zones.loadZone }));

type StarInspect = { onStarTapped: (id: string) => void; bubbleId: string | null; bubbleRef: unknown };
const seen = vi.hoisted(() => ({ starInspect: undefined as unknown, mode: "" }));
vi.mock("@/components/canvas3d", async () => {
  const React = await import("react");
  return { SceneViewport: () => React.createElement("div", { "data-testid": "scene-viewport" }) };
});
vi.mock("@/components/canvas3d/christmas/ChristmasSceneViewport", async () => {
  const React = await import("react");
  return { ChristmasSceneViewport: () => React.createElement("div", { "data-testid": "christmas-scene-viewport" }) };
});
vi.mock("@/components/canvas3d/newYear/NewYearSceneViewport", async () => {
  const React = await import("react");
  return {
    NewYearSceneViewport: ({ mode, starInspect }: { mode: string | null; starInspect?: unknown }) => {
      seen.starInspect = starInspect;
      seen.mode = mode ?? "";
      return React.createElement("div", { "data-testid": "new-year-scene-viewport", "data-mode": mode ?? "" });
    },
  };
});

const OWN = "0b6f1c3e-3333-4c2a-9d7e-000000000001";
const OTHER_OPEN = "0b6f1c3e-3333-4c2a-9d7e-000000000002";
const WISH = "สุขสันต์วันปีใหม่ 2027";
const star = (id: string, design: string, wish: string | null): PublicCreation => ({
  id,
  eventId: "new_year",
  zoneId: 2,
  appearance: { design },
  coord: { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 },
  publicWishText: wish,
  createdAt: "2026-12-28T00:00:00.000Z",
  expiresAt: "2027-01-28T00:00:00.000Z",
  displayName: null,
});
const inspectProps = () => seen.starInspect as StarInspect | undefined;
const posts: unknown[] = [];

let unregister: (() => void) | null = null;
beforeEach(() => {
  seen.starInspect = undefined;
  posts.length = 0;
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      if (init?.method === "POST") posts.push(init);
      return Response.json({ items: [] });
    }),
  );
  useUIStore.setState(useUIStore.getInitialState(), true);
  useBuilderStore.setState(useBuilderStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({
    ...INITIAL_WORLD_STATE,
    streamedZoneItems: { 2: [star(OWN, "star_sparkle_01", null), star(OTHER_OPEN, "star_classic_01", WISH)] },
  }, true);
  unregister = registerOwnedCreationPredicate((id) => id === OWN);
});
afterEach(() => {
  cleanup();
  unregister?.();
  vi.unstubAllGlobals();
});

describe("FlowRoot New Year star inspect (MFW-145)", () => {
  it("FI1 starInspect is defined with bubbleId null in SHARED_WORLD_EXPLORE and undefined after START_CREATE", async () => {
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(typeof inspectProps()?.onStarTapped).toBe("function");
    expect(inspectProps()?.bubbleId).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
    expect(inspectProps()).toBeUndefined();
  });

  it("FI2 tapping another person's open star shows the bubble and sets bubbleId", async () => {
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    act(() => inspectProps()!.onStarTapped(OTHER_OPEN));
    const bubble = screen.getByTestId("wish-bubble");
    await screen.findByText(WISH);
    expect(bubble).toHaveTextContent(DISPLAY_NAME_FALLBACK);
    expect(inspectProps()?.bubbleId).toBe(OTHER_OPEN);
  });

  it("FI3 tapping an own star shows the popup with the star thumbnail; bubbleId stays null", async () => {
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    act(() => inspectProps()!.onStarTapped(OWN));
    expect(screen.getByRole("dialog", { name: NEW_YEAR_COPY.inspect.dialogTitle })).toBeInTheDocument();
    expect(screen.getByTestId("inspect-design")).toHaveAttribute("data-design-id", "star_sparkle_01");
    expect(inspectProps()?.bubbleId).toBeNull();
  });

  it("VW3 ดูท้องฟ้า goes back to the world without creating anything", async () => {
    const { container } = render(<FlowRoot eventId="new_year" />);
    const before = await screen.findByTestId("new-year-scene-viewport");
    fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
    fireEvent.click(screen.getByRole("button", { name: "ดูท้องฟ้า" }));
    expect(container.querySelector("[data-flow-state]")).toHaveAttribute("data-flow-state", "SHARED_WORLD_EXPLORE");
    expect(container.querySelector("[data-flow-state]")).toHaveAttribute("data-ritual-phase", "IDLE");
    expect(posts).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
    expect(screen.getByTestId("new-year-scene-viewport")).toBe(before);
    expect(seen.mode).toBe("WORLD_EXPLORE");
  });
});
