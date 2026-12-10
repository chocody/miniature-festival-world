import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEventCopy } from "@/config/events/eventCopy.config";
import { LOADING_SCREEN_TIMINGS } from "@/config/loadingScreen.config";
import { useDeviceStore } from "@/store/useDeviceStore";
import { EventCopyProvider } from "./EventCopyContext";

const loads = vi.hoisted(() => ({ loading: false, listeners: new Set<() => void>() }));
vi.mock("@/components/models/designGlbLoader", () => ({
  isAnyDesignGlbLoading: () => loads.loading,
  subscribeAnyDesignGlbLoads: (l: () => void) => {
    loads.listeners.add(l);
    return () => loads.listeners.delete(l);
  },
}));

import { LOADING_SCREEN_CLASSES, LoadingScreen } from "./LoadingScreen";

const T = LOADING_SCREEN_TIMINGS;
const setLoading = (on: boolean) =>
  act(() => {
    loads.loading = on;
    for (const l of [...loads.listeners]) l();
  });
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const el = () => screen.queryByTestId("loading-screen");

interface Gate {
  profiled: boolean;
  webglAvailable: boolean;
  sceneMounted: boolean;
}
const READY: Gate = { profiled: true, webglAvailable: true, sceneMounted: true };

function mount(gate: Gate, eventId: "christmas" | "new_year" | "loy_krathong" = "christmas") {
  const ui = (g: Gate) => (
    <EventCopyProvider eventId={eventId}>
      <LoadingScreen {...g} />
    </EventCopyProvider>
  );
  const view = render(ui(gate));
  return { ...view, update: (g: Gate) => view.rerender(ui(g)) };
}

beforeEach(() => {
  vi.useFakeTimers();
  loads.loading = false;
  loads.listeners.clear();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), reducedMotion: false }, true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LoadingScreen (MFW-162)", () => {
  it("LS1 shows from the first render: the event icon, the status line and the first greeting", () => {
    for (const [eventId, icon] of [
      ["christmas", "ornament"],
      ["new_year", "star"],
      ["loy_krathong", "krathong"],
    ] as const) {
      mount({ profiled: false, webglAvailable: true, sceneMounted: false }, eventId);
      const copy = getEventCopy(eventId).loading;
      expect(el()).not.toBeNull();
      expect(el()!.dataset.loadingPhase).toBe("shown");
      expect(el()!.getAttribute("aria-busy")).toBe("true");
      expect(screen.getByRole("status").textContent).toBe(copy.status);
      expect(screen.getByTestId("loading-greeting").textContent).toBe(copy.greetings[0]);
      expect(el()!.querySelector(`svg[data-glyph="${icon}"]`)).not.toBeNull();
      cleanup();
    }
  });

  it("LS2 waits for the tier and the scene mount, then a quiet window, then fades out and unmounts", () => {
    const { update } = mount({ profiled: false, webglAvailable: true, sceneMounted: false });
    advance(T.quietMs * 4);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    update({ profiled: true, webglAvailable: true, sceneMounted: false });
    advance(T.quietMs * 4);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    update(READY);
    advance(T.quietMs - 1);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    advance(1);
    expect(el()!.dataset.loadingPhase).toBe("leaving");
    expect(el()!.className).toContain(LOADING_SCREEN_CLASSES.leaving);
    expect(el()!.style.transitionDuration).toBe(`${T.fadeMs}ms`);
    advance(T.fadeMs);
    expect(el()).toBeNull();
  });

  it("LS3 a model download holds it; a new download inside the quiet window restarts the window", () => {
    setLoading(true);
    mount(READY);
    advance(T.quietMs * 4);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    setLoading(false);
    advance(T.quietMs - 100);
    setLoading(true);
    setLoading(false);
    advance(T.quietMs - 1);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    advance(1);
    expect(el()!.dataset.loadingPhase).toBe("leaving");
  });

  it("LS4 the hard cap hides it even while a download is stuck", () => {
    setLoading(true);
    mount({ profiled: true, webglAvailable: true, sceneMounted: false });
    advance(T.maxMs - 1);
    expect(el()!.dataset.loadingPhase).toBe("shown");
    advance(1);
    expect(el()!.dataset.loadingPhase).toBe("leaving");
  });

  it("LS5 without WebGL it is done at once (the no-WebGL notice shows instead)", () => {
    mount({ profiled: true, webglAvailable: false, sceneMounted: false });
    expect(el()!.dataset.loadingPhase).toBe("leaving");
    advance(T.fadeMs);
    expect(el()).toBeNull();
  });

  it("LS6 reduced motion: no pulse, no fade; done is an instant cut", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { update } = mount({ profiled: false, webglAvailable: true, sceneMounted: false });
    expect(el()!.className).not.toContain(LOADING_SCREEN_CLASSES.fade);
    expect(el()!.style.transitionDuration).toBe("");
    expect(el()!.querySelector("svg")!.getAttribute("class")).not.toContain(LOADING_SCREEN_CLASSES.pulse);
    update(READY);
    advance(T.quietMs);
    expect(el()).toBeNull();
  });

  it("LS7 the greetings rotate and wrap", () => {
    mount({ profiled: false, webglAvailable: true, sceneMounted: false }, "new_year");
    const greetings = getEventCopy("new_year").loading.greetings;
    const text = () => screen.getByTestId("loading-greeting").textContent;
    expect(text()).toBe(greetings[0]);
    advance(T.greetingRotateMs);
    expect(text()).toBe(greetings[1]);
    advance(T.greetingRotateMs * (greetings.length - 1));
    expect(text()).toBe(greetings[0]);
  });

  it("LS8 latched: once gone it never comes back in the session", () => {
    const { update } = mount(READY);
    advance(T.quietMs);
    advance(T.fadeMs);
    expect(el()).toBeNull();
    setLoading(true);
    update({ profiled: true, webglAvailable: true, sceneMounted: true });
    advance(T.maxMs);
    expect(el()).toBeNull();
  });
});
