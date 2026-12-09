import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const OPEN_ORNAMENT_ID = "0b6f1c3e-1111-4c2a-9d7e-000000000002";
const loaded = vi.hoisted(() => ({ river: 0, christmas: 0 }));
vi.mock("@/components/canvas3d", async () => {
  loaded.river += 1;
  const React = await import("react");
  return { SceneViewport: () => React.createElement("div", { "data-testid": "scene-viewport" }) };
});
vi.mock("@/components/canvas3d/christmas/ChristmasSceneViewport", async () => {
  loaded.christmas += 1;
  const React = await import("react");
  return {
    ChristmasSceneViewport: ({ mode, ornamentInspect }: { mode: string | null; ornamentInspect?: { onOrnamentTapped: (id: string) => void } }) =>
      React.createElement(
        "div",
        {
          "data-testid": "christmas-scene-viewport",
          "data-mode": mode ?? "",
          "data-ornament-inspect": ornamentInspect !== undefined ? "on" : "off",
        },
        ornamentInspect
          ? React.createElement("button", { type: "button", onClick: () => ornamentInspect.onOrnamentTapped(OPEN_ORNAMENT_ID) }, "tap-ornament")
          : null,
      ),
  };
});

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [] })));
  useUIStore.setState(useUIStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FlowRoot scene per event (MFW-100)", () => {
  it("FC1 christmas on a profiled HIGH device mounts only the Christmas scene", async () => {
    render(<FlowRoot eventId="christmas" />);
    expect(await screen.findByTestId("christmas-scene-viewport")).toBeInTheDocument();
    expect(screen.queryByTestId("scene-viewport")).toBeNull();
  });

  it("FC2 loy_krathong mounts only the river scene", async () => {
    render(<FlowRoot eventId="loy_krathong" />);
    expect(await screen.findByTestId("scene-viewport")).toBeInTheDocument();
    expect(screen.queryByTestId("christmas-scene-viewport")).toBeNull();
  });
});

describe("FlowRoot ornament inspect mode split (MFW-112)", () => {
  const viewport = () => screen.findByTestId("christmas-scene-viewport");

  it("FR1 the scene prop is defined only in SHARED_WORLD_EXPLORE", async () => {
    render(<FlowRoot eventId="christmas" />);
    expect(await viewport()).toHaveAttribute("data-ornament-inspect", "on");
    act(() => useUIStore.setState({ flowState: "CUSTOMIZE_OBJECT" }));
    expect(await viewport()).toHaveAttribute("data-mode", "CUSTOMIZE");
    expect(await viewport()).toHaveAttribute("data-ornament-inspect", "off");
    act(() => useUIStore.setState({ flowState: "RITUAL_RELEASE" }));
    expect(await viewport()).toHaveAttribute("data-mode", "RITUAL_RELEASE");
    expect(await viewport()).toHaveAttribute("data-ornament-inspect", "off");
  });

  it("FR2 a tap shows the bubble in the overlay layer; leaving WORLD_EXPLORE closes it", async () => {
    useWorldStore.setState({
      streamedZoneItems: {
        1: [
          {
            id: OPEN_ORNAMENT_ID,
            eventId: "christmas",
            zoneId: 1,
            appearance: { design: "bell_01" },
            coord: { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg: 0, heightRatio: 0.5 },
            publicWishText: "ขอให้สุขสันต์",
            createdAt: "2026-12-20T00:00:00.000Z",
            expiresAt: "2027-01-20T00:00:00.000Z",
            displayName: null,
          },
        ],
      },
    });
    render(<FlowRoot eventId="christmas" />);
    await viewport();
    fireEvent.click(screen.getByRole("button", { name: "tap-ornament" }));
    expect(screen.getByTestId("overlay-layer")).toContainElement(screen.getByTestId("wish-bubble"));
    act(() => useUIStore.setState({ flowState: "CUSTOMIZE_OBJECT" }));
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
  });
});
