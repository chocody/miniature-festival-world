import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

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
    ChristmasSceneViewport: ({ mode }: { mode: string | null }) =>
      React.createElement("div", { "data-testid": "christmas-scene-viewport", "data-mode": mode ?? "" }),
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
