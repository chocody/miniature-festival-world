import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_SCENE_WATCHDOG_MS, RITUAL_COPY } from "@/config/ritual.config";
import { RITUAL_ERROR_KINDS, type RitualEvent } from "@/core/ritual";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { HANG_GHOST_WAIT_MS } from "@/config/events/christmas.hang.config";
import { RitualReleasePanel } from "./RitualReleasePanel";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { EventCopyProvider } from "./EventCopyContext";

afterEach(cleanup);
beforeEach(() => {
  useUIStore.setState(useUIStore.getInitialState(), true);
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
});

const ritual = () => useUIStore.getState().ritual;
const dispatch = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));

describe("RitualReleasePanel", () => {
  it("the button releases from the pier", () => {
    const release = vi.fn(async () => "saved" as const);
    render(<RitualReleasePanel animateInScene releaser={{ release }} />);
    fireEvent.click(screen.getByRole("button", { name: RITUAL_COPY.releaseButton }));
    expect(release).toHaveBeenCalledWith({ kind: "pier" });
  });

  it("disables the button while releasing and shows the status", () => {
    render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "pier" } });
    expect(screen.getByRole("button", { name: RITUAL_COPY.releaseButton })).toBeDisabled();
    expect(screen.getByTestId("ritual-status")).toHaveTextContent(RITUAL_COPY.releasing);
  });

  it.each(RITUAL_ERROR_KINDS)("shows the %s error", (kind) => {
    render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "pier" } });
    dispatch({ type: "SAVE_FAILED", attempt: 1, error: { kind } });
    expect(screen.getByTestId("ritual-status")).toHaveTextContent(RITUAL_COPY.errors[kind]);
    expect(screen.getByRole("button", { name: RITUAL_COPY.releaseButton })).toBeEnabled();
  });

  it("shows the drop hint", () => {
    render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    dispatch({ type: "DROP_REJECTED" });
    expect(screen.getByTestId("ritual-status")).toHaveTextContent(RITUAL_COPY.dropOnWater);
  });

  it("completes without animation when no scene animates", () => {
    const { rerender } = render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    expect(ritual().instant).toBe(false);
    rerender(<RitualReleasePanel animateInScene={false} releaser={{ release: vi.fn() }} />);
    expect(ritual().instant).toBe(true);
  });

  it("reduced motion removes the colour transition", () => {
    const { rerender } = render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    expect(screen.getByRole("button").className).toContain("transition-colors");
    act(() => useDeviceStore.getState().setReducedMotion(true));
    rerender(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    expect(screen.getByRole("button").className).not.toContain("transition-colors");
  });

  it("watchdog: saved but never settled skips the animation after the timeout", () => {
    vi.useFakeTimers();
    try {
      render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
      dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "pier" } });
      act(() => void vi.advanceTimersByTime(RELEASE_SCENE_WATCHDOG_MS * 2));
      expect(ritual().phase).toBe("RELEASING"); // not saved yet: the request may still be pending
      dispatch({
        type: "SAVED",
        attempt: 1,
        saved: {
          id: "x",
          zoneId: 1,
          coord: { mode: "SPLINE_PATH", laneId: 1, spawnProgress: 0.4, speedFactor: 0.008, lateralOffset: 0 },
          createdAtMs: 1,
          serverClockOffsetMs: 0,
          movedByServer: false,
        },
      });
      act(() => void vi.advanceTimersByTime(RELEASE_SCENE_WATCHDOG_MS - 1));
      expect(ritual().phase).toBe("RELEASING");
      act(() => void vi.advanceTimersByTime(1));
      expect(ritual().phase).toBe("RELEASED");
    } finally {
      vi.useRealTimers();
    }
  });

  it("fits a 360 px container", () => {
    const { container } = render(
      <div style={{ width: 360 }}>
        <RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />
      </div>,
    );
    expect(container.querySelector("button")!.scrollWidth).toBeLessThanOrEqual(360);
  });

  it("CC2 (MFW-91): christmas copy: panel, release button and hint", () => {
    render(
      <EventCopyProvider eventId="christmas">
        <RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />
      </EventCopyProvider>,
    );
    const c = CHRISTMAS_COPY.ritual;
    expect(screen.getByRole("region", { name: c.panelLabel })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: c.releaseButton })).toBeInTheDocument();
    expect(screen.getByText(c.hint)).toBeInTheDocument();
  });
});

describe("RitualReleasePanel rate limit (MFW-121)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const limit = (ms: number) => {
    dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "pier" } });
    dispatch({ type: "SAVE_FAILED", attempt: 1, error: { kind: "rate_limited" }, retryAtMs: Date.now() + ms });
  };

  it("RP-RL1 the button waits out the deadline", () => {
    render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    limit(3000);
    expect(screen.getByTestId("ritual-status")).toHaveTextContent(RITUAL_COPY.errors.rate_limited);
    const button = screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button).toBeDisabled();
    act(() => vi.advanceTimersByTime(2999));
    expect(button).toBeDisabled();
    act(() => vi.advanceTimersByTime(1));
    expect(button).toBeEnabled();
  });

  it("RP-RL2 Christmas wording", () => {
    render(
      <EventCopyProvider eventId="christmas">
        <RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />
      </EventCopyProvider>,
    );
    limit(3000);
    expect(screen.getByTestId("ritual-status")).toHaveTextContent(CHRISTMAS_COPY.ritual.errors.rate_limited);
    expect(screen.getByRole("button", { name: CHRISTMAS_COPY.ritual.releaseButton })).toBeDisabled();
  });

  it("RP-RL3 a rejected drop does not lift the wait", () => {
    render(<RitualReleasePanel animateInScene releaser={{ release: vi.fn() }} />);
    limit(3000);
    dispatch({ type: "DROP_REJECTED" });
    const button = screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button).toBeDisabled();
    act(() => vi.advanceTimersByTime(3000));
    expect(button).toBeEnabled();
  });
});

describe("RitualReleasePanel hang candidate (MFW-107)", () => {
  const slot = Object.freeze({ mode: "CYLINDRICAL_SURFACE" as const, tierId: 11, angleDeg: 15, heightRatio: 0.625 });

  it("RP-H1 a ghost slot → the button hangs there", () => {
    const release = vi.fn(async () => "saved" as const);
    render(<RitualReleasePanel animateInScene releaser={{ release }} getHangCandidate={() => slot} hangCandidateReady />);
    fireEvent.click(screen.getByRole("button", { name: RITUAL_COPY.releaseButton }));
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith({ kind: "hang", candidate: slot });
  });

  it("RP-H2 without a getter (no tree scene, e.g. no WebGL) the button releases with the default candidate (pier)", () => {
    const release = vi.fn(async () => "saved" as const);
    render(<RitualReleasePanel animateInScene releaser={{ release }} />);
    const button = screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(release).toHaveBeenCalledWith({ kind: "pier" });
  });

  it("RP-H3 with a getter the button waits for the ghost: disabled until ready, never a pier release", () => {
    const release = vi.fn(async () => "saved" as const);
    let ghost: typeof slot | null = null;
    const { rerender } = render(<RitualReleasePanel animateInScene releaser={{ release }} getHangCandidate={() => ghost} />);
    const button = () => screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button()).toBeDisabled();
    fireEvent.click(button());
    expect(release).not.toHaveBeenCalled();
    ghost = slot;
    rerender(<RitualReleasePanel animateInScene releaser={{ release }} getHangCandidate={() => ghost} hangCandidateReady />);
    expect(button()).toBeEnabled();
    fireEvent.click(button());
    expect(release).toHaveBeenCalledWith({ kind: "hang", candidate: slot });
    ghost = null;
    fireEvent.click(button()); // a ghost gone between render and click: nothing, never the pier
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("RP-H4 recovery: no ghost after HANG_GHOST_WAIT_MS → the button is enabled with the default (server-placed) release", () => {
    vi.useFakeTimers();
    try {
      const release = vi.fn(async () => "saved" as const);
      render(<RitualReleasePanel animateInScene releaser={{ release }} getHangCandidate={() => null} />);
      const button = () => screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
      expect(button()).toBeDisabled();
      act(() => vi.advanceTimersByTime(HANG_GHOST_WAIT_MS - 1));
      expect(button()).toBeDisabled();
      act(() => vi.advanceTimersByTime(1));
      expect(button()).toBeEnabled();
      fireEvent.click(button());
      expect(release).toHaveBeenCalledWith({ kind: "pier" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("RP-H5 recovery: a zone load error enables the button at once with the default release; a ghost still wins", () => {
    const release = vi.fn(async () => "saved" as const);
    let ghost: typeof slot | null = null;
    render(<RitualReleasePanel animateInScene releaser={{ release }} getHangCandidate={() => ghost} />);
    const button = () => screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button()).toBeDisabled();
    act(() => useWorldStore.setState({ zoneStatus: "error" }));
    expect(button()).toBeEnabled();
    fireEvent.click(button());
    expect(release).toHaveBeenLastCalledWith({ kind: "pier" });
    ghost = slot;
    fireEvent.click(button());
    expect(release).toHaveBeenLastCalledWith({ kind: "hang", candidate: slot });
  });
});

describe("RitualReleasePanel send candidate (MFW-141)", () => {
  const slot = Object.freeze({ mode: "PLANAR_ZONE" as const, u: 0.5, v: 0.25 });

  it("RP-S1 a ready send ghost → one send at the ghost", () => {
    const release = vi.fn(async () => "saved" as const);
    render(<RitualReleasePanel animateInScene releaser={{ release }} getSendCandidate={() => slot} sendCandidateReady />);
    fireEvent.click(screen.getByRole("button", { name: RITUAL_COPY.releaseButton }));
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith({ kind: "send", candidate: slot });
  });

  it("RP-S2 not ready → disabled and nothing is released", () => {
    const release = vi.fn(async () => "saved" as const);
    render(<RitualReleasePanel animateInScene releaser={{ release }} getSendCandidate={() => null} />);
    const button = screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(release).not.toHaveBeenCalled();
  });

  it("RP-S3 recovery: no ghost after HANG_GHOST_WAIT_MS → enabled with the default (pier) release", () => {
    vi.useFakeTimers();
    try {
      const release = vi.fn(async () => "saved" as const);
      render(<RitualReleasePanel animateInScene releaser={{ release }} getSendCandidate={() => null} />);
      const button = () => screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
      act(() => vi.advanceTimersByTime(HANG_GHOST_WAIT_MS - 1));
      expect(button()).toBeDisabled();
      act(() => vi.advanceTimersByTime(1));
      expect(button()).toBeEnabled();
      fireEvent.click(button());
      expect(release).toHaveBeenCalledWith({ kind: "pier" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("RP-S4 a zone load error enables the button at once; a later ghost still sends", () => {
    const release = vi.fn(async () => "saved" as const);
    let ghost: typeof slot | null = null;
    render(<RitualReleasePanel animateInScene releaser={{ release }} getSendCandidate={() => ghost} />);
    const button = () => screen.getByRole("button", { name: RITUAL_COPY.releaseButton });
    expect(button()).toBeDisabled();
    act(() => useWorldStore.setState({ zoneStatus: "error" }));
    expect(button()).toBeEnabled();
    fireEvent.click(button());
    expect(release).toHaveBeenLastCalledWith({ kind: "pier" });
    ghost = slot;
    fireEvent.click(button());
    expect(release).toHaveBeenLastCalledWith({ kind: "send", candidate: slot });
  });
});
