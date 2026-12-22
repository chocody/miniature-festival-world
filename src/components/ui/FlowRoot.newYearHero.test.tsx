import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newYearConfig, newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { WORLD_VIEW_ROTATE_BUTTON_COPY } from "@/config/interaction.config";
import { useBuilderStore } from "@/store/useBuilderStore";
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
    NewYearSceneViewport: ({
      heroDesign,
      viewControlRef,
      signLit,
      fireworkShowAtMs,
    }: {
      heroDesign?: string;
      viewControlRef?: unknown;
      signLit?: boolean;
      fireworkShowAtMs?: number | null;
    }) =>
      React.createElement("div", {
        "data-testid": "new-year-scene-viewport",
        "data-hero-design": heroDesign ?? "",
        "data-sign-lit": String(signLit),
        "data-show-at": String(fireworkShowAtMs),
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

describe("FlowRoot New Year hero (MFW-140)", () => {
  it("FN1 new_year renders the New Year viewport with the default star and a view ref, then the customizer", async () => {
    render(<FlowRoot eventId="new_year" />);
    const viewport = await screen.findByTestId("new-year-scene-viewport");
    expect(screen.queryByTestId("scene-viewport")).toBeNull();
    expect(screen.queryByTestId("christmas-scene-viewport")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
    expect(await screen.findByTestId("customizer-panel")).toBeInTheDocument();
    expect(viewport).toHaveAttribute("data-hero-design", "star_classic_01");
    expect(screen.getByTestId("new-year-scene-viewport")).toHaveAttribute("data-has-view-ref", "true");
  });

  it("FN2 a chosen star reaches the viewport; the day / night switch is hidden for new_year only", async () => {
    const { unmount } = render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    act(() => {
      useBuilderStore.getState().chooseDesign("new_year", "star_sparkle_01");
    });
    expect(screen.getByTestId("new-year-scene-viewport")).toHaveAttribute("data-hero-design", "star_sparkle_01");
    expect(screen.queryByTestId("day-night-toggle")).toBeNull();
    unmount();
    for (const id of ["christmas", "loy_krathong"] as const) {
      const r = render(<FlowRoot eventId={id} />);
      await screen.findByTestId(id === "christmas" ? "christmas-scene-viewport" : "scene-viewport");
      expect(screen.getByTestId("day-night-toggle")).toBeInTheDocument();
      r.unmount();
    }
  });

  it("FN2b the sky launch switch shows on Loy Krathong only: Christmas and New Year launch fireworks only (MFW-164)", async () => {
    for (const [id, viewport, shown] of [
      ["loy_krathong", "scene-viewport", true],
      ["christmas", "christmas-scene-viewport", false],
      ["new_year", "new-year-scene-viewport", false],
    ] as const) {
      const r = render(<FlowRoot eventId={id} />);
      await screen.findByTestId(viewport);
      if (shown) expect(screen.getByTestId("sky-launch-switch"), id).toBeInTheDocument();
      else expect(screen.queryByTestId("sky-launch-switch"), id).toBeNull();
      r.unmount();
    }
  });

  it("FN3 Christmas and Loy still pick their own viewports", async () => {
    const a = render(<FlowRoot eventId="christmas" />);
    await screen.findByTestId("christmas-scene-viewport");
    expect(screen.queryByTestId("new-year-scene-viewport")).toBeNull();
    a.unmount();
    render(<FlowRoot eventId="loy_krathong" />);
    await screen.findByTestId("scene-viewport");
    expect(screen.queryByTestId("new-year-scene-viewport")).toBeNull();
    expect(screen.queryByTestId("christmas-scene-viewport")).toBeNull();
  });

  it("FN4 the rotate button is absent for new_year (no orbit) and present for christmas and loy_krathong (MFW-137)", async () => {
    const rotate = { name: WORLD_VIEW_ROTATE_BUTTON_COPY.ariaLabel };
    const ny = render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(screen.queryByRole("button", rotate)).toBeNull();
    ny.unmount();
    for (const id of ["christmas", "loy_krathong"] as const) {
      const r = render(<FlowRoot eventId={id} />);
      await screen.findByTestId(id === "christmas" ? "christmas-scene-viewport" : "scene-viewport");
      expect(screen.getByRole("button", rotate)).toBeInTheDocument();
      r.unmount();
    }
  });
});

describe("FlowRoot New Year countdown (MFW-147)", () => {
  const TARGET = Date.parse("2027-01-01T00:00:00+07:00");

  it("FCD1 new_year with a target shows the sky countdown in every step; other events and no target do not", async () => {
    const { unmount } = render(<FlowRoot eventId="new_year" countdownTargetAtMs={TARGET} />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(screen.getByTestId("new-year-countdown")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
    expect(await screen.findByTestId("customizer-panel")).toBeInTheDocument();
    expect(screen.getByTestId("new-year-countdown")).toBeInTheDocument();
    unmount();

    const noTarget = render(<FlowRoot eventId="new_year" />);
    await screen.findByTestId("new-year-scene-viewport");
    expect(screen.queryByTestId("new-year-countdown")).toBeNull();
    noTarget.unmount();

    render(<FlowRoot eventId="christmas" countdownTargetAtMs={TARGET} />);
    await screen.findByTestId("christmas-scene-viewport");
    expect(screen.queryByTestId("new-year-countdown")).toBeNull();
  });

  it("FCD2 (MFW-172) the 2027 sign follows the countdown's phase: dim before, lit in show and greeting, dim after and without a target", async () => {
    const signAt = async (sinceMs: number | null) => {
      const view = render(<FlowRoot eventId="new_year" countdownTargetAtMs={sinceMs === null ? undefined : Date.now() - sinceMs} />);
      const lit = (await screen.findByTestId("new-year-scene-viewport")).getAttribute("data-sign-lit");
      view.unmount();
      return lit;
    };
    const { showMs, greetingEndMs, finalMinuteMs } = newYearCountdownConfig;
    expect(await signAt(-2 * finalMinuteMs)).toBe("false");
    expect(await signAt(-finalMinuteMs / 2)).toBe("false");
    expect(await signAt(showMs / 2)).toBe("true");
    expect(await signAt((showMs + greetingEndMs) / 2)).toBe("true");
    expect(await signAt(greetingEndMs + 1_000)).toBe("false");
    expect(await signAt(null)).toBe("false");
  });

  it("FCD3 (MFW-148) the scene gets the midnight of the firework show in the show phase only", async () => {
    const showAt = async (target: number | undefined) => {
      const view = render(<FlowRoot eventId="new_year" countdownTargetAtMs={target} />);
      const at = (await screen.findByTestId("new-year-scene-viewport")).getAttribute("data-show-at");
      view.unmount();
      return at;
    };
    const { showMs, greetingEndMs, finalMinuteMs } = newYearCountdownConfig;
    const midnight = Date.now() - showMs / 2;
    expect(await showAt(midnight)).toBe(String(midnight));
    expect(await showAt(Date.now() + finalMinuteMs / 2)).toBe("null");
    expect(await showAt(Date.now() - (showMs + greetingEndMs) / 2)).toBe("null");
    expect(await showAt(undefined)).toBe("null");
  });

  it("FCD4 (MFW-177) the replay button is there while exploring after the greeting, until the event closes, not while customizing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(TARGET + newYearCountdownConfig.greetingEndMs + 1_000);
      const view = render(<FlowRoot eventId="new_year" countdownTargetAtMs={TARGET} />);
      const scene = () => screen.getByTestId("new-year-scene-viewport");
      await screen.findByTestId("new-year-scene-viewport");
      fireEvent.click(screen.getByTestId("show-replay"));
      expect(screen.getByTestId("new-year-countdown")).toHaveAttribute("data-countdown-phase", "final_minute");
      fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.create.start }));
      expect(await screen.findByTestId("customizer-panel")).toBeInTheDocument();
      expect(screen.queryByTestId("show-replay")).toBeNull();
      expect(screen.getByTestId("new-year-countdown")).toHaveAttribute("data-countdown-phase", "after");
      expect(scene()).toHaveAttribute("data-sign-lit", "false");
      expect(scene()).toHaveAttribute("data-show-at", "null");
      view.unmount();
      vi.setSystemTime(Date.parse(newYearConfig.dateWindows[0].endsAt));
      render(<FlowRoot eventId="new_year" countdownTargetAtMs={TARGET} />);
      await screen.findByTestId("new-year-scene-viewport");
      expect(screen.queryByTestId("show-replay")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
