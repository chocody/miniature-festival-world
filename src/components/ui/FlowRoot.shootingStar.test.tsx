import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewYearShootingStarProps } from "@/components/canvas3d/newYear/NewYearShootingStar";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_COPY, NEW_YEAR_SHOOTING_STAR_COPY as COPY } from "@/config/events/newYear.copy";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { GIFT_WISH } from "@/config/giftWish.config";
import { MY_CREATIONS_STORAGE_KEY } from "@/config/ownership.config";
import { skySlots } from "@/core/world/constellationSky";
import type { WishFlightProps } from "@/core/world/wishFlight";
import type { PublicCreation } from "@/services/api/creationTypes";
import { getReportSession } from "@/services/api/reportClient";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

/** MFW-176: the shooting star through the real FlowRoot, bubble and overlay; the scene is a stub that holds its props. */
const zones = vi.hoisted(() => ({
  enterWorld: vi.fn(async () => "loaded"),
  leaveWorld: vi.fn(),
  loadZone: vi.fn(async () => "loaded"),
  noteOwnSave: vi.fn(),
  retry: vi.fn(async () => "loaded"),
  setStreamRadius: vi.fn(),
  jumpBy: vi.fn(),
  setCurrentStretch: vi.fn(),
  showLoadedZone: vi.fn(),
  registerTravelDriver: vi.fn(() => () => {}),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones, loadZone: zones.loadZone }));

interface SceneProps {
  shootingStar?: NewYearShootingStarProps;
  wishFlight?: WishFlightProps;
  starInspect?: { onStarTapped: (id: string) => void; bubbleId: string | null };
}
const scene = vi.hoisted(() => ({ props: {} as SceneProps }));
vi.mock("@/components/canvas3d/newYear/NewYearSceneViewport", async () => {
  const React = await import("react");
  return {
    NewYearSceneViewport: (props: SceneProps) => {
      React.useEffect(() => {
        scene.props = props;
      });
      return React.createElement("div", { "data-testid": "new-year-scene-viewport" });
    },
  };
});

const SLOTS = skySlots(NEW_YEAR_SKY);
const uuid = (zone: number, i: number) => `0b6f1c3e-1111-4c2a-9d7e-${String(zone * 1000 + i).padStart(12, "0")}`;
const wishOf = (zone: number, i: number) => `สวัสดีปีใหม่ ${zone}/${i}`;
const star = (zoneId: number, i: number, extra: Record<string, unknown> = {}): PublicCreation =>
  ({
    id: uuid(zoneId, i),
    eventId: "new_year",
    zoneId,
    appearance: { design: STAR_DESIGN_IDS[0] },
    coord: { ...SLOTS[i] },
    publicWishText: wishOf(zoneId, i),
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-20T00:00:00.000Z",
    displayName: null,
    ...extra,
  }) as PublicCreation;

const stream = (streamedZoneItems: Record<number, readonly PublicCreation[]>, zoneCount = Math.max(...Object.keys(streamedZoneItems).map(Number))) =>
  useWorldStore.setState({ eventId: "new_year", zoneCount, currentZoneId: zoneCount, zoneStatus: "ready", streamedZoneItems });

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  void init;
  return Response.json({ url: String(input), items: [] });
});
const creationCalls = () => fetchMock.mock.calls.map(([url]) => String(url)).filter((u) => u.startsWith("/api/creations?"));
const zoneBody = (url: RequestInfo | URL, items: (zone: number) => readonly PublicCreation[]) => {
  const zoneId = Number(new URL(String(url), "http://localhost").searchParams.get("zone"));
  return Response.json({ eventId: "new_year", zoneId, limit: 80, items: items(zoneId) });
};
const ownList = (...ids: string[]) =>
  localStorage.setItem(
    MY_CREATIONS_STORAGE_KEY,
    JSON.stringify(ids.map((id) => ({ id, eventId: "new_year", zoneId: 1, createdAt: new Date().toISOString(), expiresAt: "2099-01-20T00:00:00.000Z" }))),
  );

const button = () => screen.getByRole("button", { name: COPY.button });
const wrapper = () => screen.getByTestId("shooting-star-wish");
const phase = () => wrapper().dataset.shootingStarPhase;
const flight = () => scene.props.wishFlight?.flight ?? null;
const allowed = () => scene.props.shootingStar!.allowed;
const bubble = () => screen.queryByTestId("wish-bubble");
const tapStar = () => act(async () => scene.props.shootingStar!.onTapped());
const press = () =>
  act(async () => {
    fireEvent.click(button());
  });
const arrive = () => act(() => scene.props.wishFlight!.onArrive(flight()!.seq));
async function open(countdownTargetAtMs?: number): Promise<ReturnType<typeof render>> {
  const view = render(<FlowRoot eventId="new_year" countdownTargetAtMs={countdownTargetAtMs} />);
  await screen.findByTestId("new-year-scene-viewport");
  return view;
}

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockClear();
  fetchMock.mockImplementation(async () => Response.json({ items: [] }));
  vi.stubGlobal("fetch", fetchMock);
  zones.showLoadedZone.mockClear();
  zones.showLoadedZone.mockImplementation((zoneId: number, items: readonly PublicCreation[]) =>
    useWorldStore.setState((s) => ({ currentZoneId: zoneId, streamedZoneItems: { ...s.streamedZoneItems, [zoneId]: items } })),
  );
  useUIStore.setState(useUIStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH", reducedMotion: false }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  scene.props = {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the shooting star's wish (MFW-176)", () => {
  it("FS1 only in the New Year shared world: allowed there, gone while making a star", async () => {
    stream({ 1: [star(1, 0)] });
    await open();
    expect(allowed()).toBe(true);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/creations?"))).toEqual([]);
    act(() => useUIStore.getState().dispatch({ type: "START_CREATE" }));
    expect(scene.props.shootingStar).toBeUndefined();
    expect(scene.props.wishFlight).toBeUndefined();
    expect(screen.queryByTestId("shooting-star-wish")).toBeNull();
  });

  it("FS2 a tap leads to someone's wish and opens the ordinary bubble with its report control on arrival; no star meanwhile", async () => {
    stream({ 1: [star(1, 0), star(1, 1, { publicWishText: null })] });
    await open();
    await tapStar();
    expect(phase()).toBe("flying");
    expect(allowed()).toBe(false);
    expect(flight()).toStrictEqual({ id: uuid(1, 0), zoneId: 1, seq: 1 });
    expect(bubble()).toBeNull();
    arrive();
    expect(bubble()).toBeInTheDocument();
    expect(scene.props.starInspect!.bubbleId).toBe(uuid(1, 0));
    await screen.findByText(wishOf(1, 0));
    expect(screen.getByLabelText("รายงาน")).toBeInTheDocument();
    expect(allowed()).toBe(false); // the bubble is open
  });

  it("FS3 the pick is the gift's: never an own star, a reported one, one without a public wish or one the sky cannot draw", async () => {
    vi.spyOn(getReportSession(), "hasReported").mockImplementation((id) => id === uuid(1, 1));
    ownList(uuid(1, 0));
    const spline = { mode: "SPLINE_PATH", laneId: 1, spawnProgress: 0, speedFactor: 0, lateralOffset: 0 };
    stream({ 1: [star(1, 0), star(1, 1), star(1, 2, { publicWishText: null }), star(1, 3, { coord: spline }), star(1, 5)] });
    await open();
    for (let i = 0; i < 4; i++) {
      await tapStar();
      expect(flight()!.id).toBe(uuid(1, 5));
      arrive();
    }
  });

  it("FS4 with nothing to open, or no connection, the star says nothing; its button does", async () => {
    stream({ 40: [] }, 40);
    fetchMock.mockImplementation(async (url) => zoneBody(url, () => []));
    await open();
    await tapStar();
    await waitFor(() => expect(phase()).toBe("idle"));
    expect(creationCalls()).toHaveLength(GIFT_WISH.maxZoneLoads);
    expect(screen.queryByText(COPY.empty)).toBeNull();
    await press();
    const shown = await screen.findAllByText(COPY.empty);
    expect(shown).toHaveLength(2);
    expect(shown.filter((el) => el.closest('[data-overlay-slot="panel"]') !== null)).toHaveLength(1);

    fetchMock.mockImplementation(async () => new Response(null, { status: 500 }));
    await tapStar();
    await waitFor(() => expect(phase()).toBe("idle"));
    expect(screen.queryByText(COPY.failed)).toBeNull();
    await press();
    expect(await screen.findAllByText(COPY.failed)).toHaveLength(2);
    expect(bubble()).toBeNull();
  });

  it("FS5 the scene's cancel, a step into making a star and the navigator during the search each end it; no bubble later", async () => {
    stream({ 1: [star(1, 0), star(1, 1)] });
    await open();
    await tapStar();
    const { onArrive, flight: led } = scene.props.wishFlight!;
    act(() => scene.props.wishFlight!.onCancel());
    expect(flight()).toBeNull();
    act(() => onArrive(led!.seq));
    expect(bubble()).toBeNull();
    expect(allowed()).toBe(true);

    await tapStar();
    act(() => useUIStore.getState().dispatch({ type: "START_CREATE" }));
    act(() => useUIStore.getState().dispatch({ type: "CANCEL_CREATE" }));
    expect(phase()).toBe("idle");

    stream({ 40: [] }, 40);
    const signals: AbortSignal[] = [];
    fetchMock.mockImplementation((_, init) => {
      signals.push(init!.signal!);
      return new Promise(() => {});
    });
    await tapStar();
    expect(phase()).toBe("loading");
    expect(scene.props.shootingStar!.waiting).toBe(true);
    act(() => useWorldStore.setState({ currentZoneId: 12 }));
    expect(phase()).toBe("idle");
    expect(signals.at(-1)!.aborted).toBe(true);
  });

  it("FS6 the star vanished on the way: it ends quietly", async () => {
    stream({ 1: [star(1, 0)] });
    await open();
    await tapStar();
    act(() => stream({ 1: [] }));
    arrive();
    expect(bubble()).toBeNull();
    expect(phase()).toBe("idle");
    expect(screen.queryByText(COPY.empty)).toBeNull();
  });

  it("FS7 none while a popup, a bubble or the list of own stars is open", async () => {
    ownList(uuid(1, 0), uuid(1, 1));
    stream({ 1: [star(1, 0), star(1, 1), star(1, 2)] });
    await open();
    act(() => scene.props.starInspect!.onStarTapped(uuid(1, 2)));
    expect(allowed()).toBe(false);
    cleanup();
    await open();
    expect(allowed()).toBe(true);
    const findMy = screen.getByRole("button", { name: NEW_YEAR_COPY.myCreations.openButton });
    fireEvent.click(findMy);
    expect(screen.getByTestId("my-creations-list")).toBeInTheDocument();
    expect(allowed()).toBe(false);
    fireEvent.click(findMy);
    expect(allowed()).toBe(true);
  });

  it("FS8 the final minute and the show, a replay too: no star, the flight ends, the button waits; both are back afterwards", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const target = Date.parse("2026-12-31T17:00:00.000Z");
    const { finalMinuteMs, greetingEndMs } = newYearCountdownConfig;
    vi.setSystemTime(target - finalMinuteMs - 3_000);
    stream({ 1: [star(1, 0)] });
    await open(target);
    expect(allowed()).toBe(true);
    await tapStar();
    expect(flight()).not.toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(4_000));
    expect(flight()).toBeNull();
    expect(allowed()).toBe(false);
    expect(button()).toHaveAttribute("aria-disabled", "true");
    await press();
    expect(phase()).toBe("idle");
    await act(async () => vi.advanceTimersByTimeAsync(finalMinuteMs));
    expect(allowed()).toBe(false); // the show
    await act(async () => vi.advanceTimersByTimeAsync(greetingEndMs + 1_000));
    expect(allowed()).toBe(true);
    fireEvent.click(screen.getByTestId("show-replay"));
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(allowed()).toBe(false);
  });

  it("FS9 reduced motion: never a star, the button always shows; otherwise it shows only with the focus", async () => {
    stream({ 1: [star(1, 0)] });
    await open();
    expect(wrapper()).toHaveClass("sr-only", "focus-within:not-sr-only");
    act(() => useDeviceStore.setState({ reducedMotion: true }));
    expect(wrapper()).not.toHaveClass("sr-only");
    expect(button()).toHaveClass("min-h-11", "min-w-11");
    expect(allowed()).toBe(false);
    await press();
    expect(button()).toHaveAttribute("aria-pressed", "true");
    arrive();
    expect(bubble()).toBeInTheDocument();
  });

  it("FS10 only a public id, zone and count reach the scene, and nothing is stored or logged (invariant C)", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    stream({ 1: [star(1, 0, { ownerToken: "tok-SECRET", owner_token_hash: "hash-SECRET", private_wish_text: "priv-SECRET" })] });
    await open();
    const stored = JSON.stringify({ ...localStorage });
    await tapStar();
    expect(Object.keys(flight()!).sort()).toEqual(["id", "seq", "zoneId"]);
    arrive();
    await screen.findByText(wishOf(1, 0));
    expect(document.body.innerHTML).not.toMatch(/SECRET|owner_?token|private_wish/i);
    expect(JSON.stringify({ ...localStorage })).toBe(stored);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
