import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

const zones = vi.hoisted(() => ({
  enterWorld: vi.fn(async () => "loaded"),
  leaveWorld: vi.fn(),
  loadZone: vi.fn(async () => "loaded"),
  noteOwnSave: vi.fn(),
  retry: vi.fn(async () => "loaded"),
  setStreamRadius: vi.fn(),
  jumpBy: vi.fn(),
  setCurrentStretch: vi.fn(),
  registerTravelDriver: vi.fn(() => () => {}),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones, loadZone: zones.loadZone }));

vi.mock("@/components/canvas3d", async () => {
  const React = await import("react");
  return { SceneViewport: () => React.createElement("div", { "data-testid": "scene-viewport" }) };
});
vi.mock("@/components/canvas3d/christmas/ChristmasSceneViewport", async () => {
  const React = await import("react");
  return {
    ChristmasSceneViewport: ({ heroDesign, viewControlRef }: { heroDesign?: string; viewControlRef?: unknown }) =>
      React.createElement("div", {
        "data-testid": "christmas-scene-viewport",
        "data-hero-design": heroDesign ?? "",
        "data-has-view-ref": String(typeof viewControlRef === "object" && viewControlRef !== null),
      }),
  };
});

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [] })));
  useUIStore.setState(useUIStore.getInitialState(), true);
  useBuilderStore.setState(useBuilderStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FlowRoot Christmas hero (MFW-106)", () => {
  it("FH1 the viewport gets the default design and a view control ref", async () => {
    render(<FlowRoot eventId="christmas" />);
    await screen.findByTestId("christmas-scene-viewport");
    fireEvent.click(screen.getByRole("button", { name: CHRISTMAS_COPY.create.start }));
    expect(await screen.findByTestId("customizer-panel")).toBeInTheDocument();
    const viewport = screen.getByTestId("christmas-scene-viewport");
    expect(viewport).toHaveAttribute("data-hero-design", "ball_01");
    expect(viewport).toHaveAttribute("data-has-view-ref", "true");
  });

  it("FH2 a chosen design reaches the viewport", async () => {
    render(<FlowRoot eventId="christmas" />);
    await screen.findByTestId("christmas-scene-viewport");
    act(() => {
      useBuilderStore.getState().chooseDesign("christmas", "stocking_01");
    });
    expect(screen.getByTestId("christmas-scene-viewport")).toHaveAttribute("data-hero-design", "stocking_01");
  });
});
