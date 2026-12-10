import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { SkySlot } from "@/core/ritual";
import { skySlots } from "@/core/world/constellationSky";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

/* MFW-141: FlowRoot wires the New Year send mode — the flick's onSend and the ส่งดาว button both send at the ghost slot. */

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

const releaser = vi.hoisted(() => ({
  release: vi.fn(async () => "saved" as const),
  onCreationSaved: vi.fn(() => () => {}),
}));
vi.mock("@/services/api/releaseCreation", () => ({ getReleaseCreation: () => releaser }));

interface CapturedProps {
  sendGhostRef?: RefObject<SkySlot | null>;
  onSend?: (slot: SkySlot) => void;
  onSendGhostReady?: (ready: boolean) => void;
}
const captured = vi.hoisted(() => ({ props: null as CapturedProps | null }));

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
    NewYearSceneViewport: (props: CapturedProps) => {
      captured.props = props;
      return React.createElement("div", { "data-testid": "new-year-scene-viewport" });
    },
  };
});

const S = skySlots(NEW_YEAR_SKY);
const sendButton = () => screen.getByRole("button", { name: NEW_YEAR_COPY.ritual.releaseButton });

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [] })));
  useUIStore.setState(useUIStore.getInitialState(), true);
  useBuilderStore.setState(useBuilderStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  releaser.release.mockClear();
  captured.props = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FlowRoot New Year send (MFW-141)", () => {
  it("FS1 RITUAL_RELEASE: the viewport's onSend sends at the slot", async () => {
    useUIStore.setState({ flowState: "RITUAL_RELEASE" });
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(captured.props?.onSend).toBeTypeOf("function");
    act(() => captured.props?.onSend?.(S[3]));
    expect(releaser.release).toHaveBeenCalledTimes(1);
    expect(releaser.release).toHaveBeenCalledWith({ kind: "send", candidate: S[3] });
  });

  it("FS2 SHARED_WORLD_EXPLORE: no onSend", async () => {
    useUIStore.setState({ flowState: "SHARED_WORLD_EXPLORE" });
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(captured.props).not.toBeNull();
    expect(captured.props?.onSend).toBeUndefined();
  });

  it("FS3 the ส่งดาว button waits for the ghost, then sends at the ref's slot", async () => {
    useUIStore.setState({ flowState: "RITUAL_RELEASE" });
    render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(sendButton()).toBeDisabled();
    const ref = captured.props?.sendGhostRef;
    expect(ref).toBeDefined();
    ref!.current = S[5];
    act(() => captured.props?.onSendGhostReady?.(true));
    expect(sendButton()).toBeEnabled();
    fireEvent.click(sendButton());
    expect(releaser.release).toHaveBeenCalledWith({ kind: "send", candidate: S[5] });
  });
});
