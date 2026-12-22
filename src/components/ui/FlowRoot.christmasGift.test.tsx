import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChristmasOrnamentInspectProps } from "@/components/canvas3d/christmas/ornamentInspect";
import type { ChristmasGiftProps } from "@/components/canvas3d/christmas/useGiftFlight";
import { CHRISTMAS_GIFT_COPY } from "@/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { GIFT_WISH } from "@/config/giftWish.config";
import { slotsOfBand } from "@/core/world/growingTree";
import type { PublicCreation } from "@/services/api/creationTypes";
import { getReportSession } from "@/services/api/reportClient";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { FlowRoot } from "./FlowRoot";

/** MFW-175: the gift button through the real FlowRoot, bubble and overlay; the scene is a stub that holds the gift and tap props. */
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
  gift?: ChristmasGiftProps;
  ornamentInspect?: ChristmasOrnamentInspectProps;
}
const scene = vi.hoisted(() => ({ props: {} as SceneProps }));
vi.mock("@/components/canvas3d/christmas/ChristmasSceneViewport", async () => {
  const React = await import("react");
  return {
    ChristmasSceneViewport: (props: SceneProps) => {
      React.useEffect(() => {
        scene.props = props;
      });
      return React.createElement("div", { "data-testid": "christmas-scene-viewport" });
    },
  };
});

const uuid = (zone: number, i: number) => `0b6f1c3e-1111-4c2a-9d7e-${String(zone * 1000 + i).padStart(12, "0")}`;
const wishOf = (zone: number, i: number) => `ขอให้สุขสันต์ ${zone}/${i}`;
const ornament = (zoneId: number, i: number, extra: Record<string, unknown> = {}): PublicCreation =>
  ({
    id: uuid(zoneId, i),
    eventId: "christmas",
    zoneId,
    appearance: { design: "bell_01" },
    coord: slotsOfBand(CHRISTMAS_TREE, zoneId)[i],
    publicWishText: wishOf(zoneId, i),
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2099-01-20T00:00:00.000Z",
    displayName: null,
    ...extra,
  }) as PublicCreation;

const stream = (streamedZoneItems: Record<number, readonly PublicCreation[]>, zoneCount = Math.max(...Object.keys(streamedZoneItems).map(Number))) =>
  useWorldStore.setState({ eventId: "christmas", zoneCount, currentZoneId: zoneCount, zoneStatus: "ready", streamedZoneItems });

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  void init;
  return Response.json({ url: String(input), items: [] });
});
const creationCalls = () => fetchMock.mock.calls.map(([url]) => String(url)).filter((u) => u.startsWith("/api/creations?"));
const bandBody = (url: RequestInfo | URL, items: (zone: number) => readonly PublicCreation[]) => {
  const zoneId = Number(new URL(String(url), "http://localhost").searchParams.get("zone"));
  return Response.json({ eventId: "christmas", zoneId, limit: 80, items: items(zoneId) });
};

const button = () => screen.getByRole("button", { name: CHRISTMAS_GIFT_COPY.button });
const phase = () => screen.getByTestId("gift-wish").dataset.giftPhase;
const flight = () => scene.props.gift?.flight ?? null;
const bubble = () => screen.queryByTestId("wish-bubble");
async function press(): Promise<void> {
  await act(async () => {
    fireEvent.click(button());
  });
}
const arrive = () => act(() => scene.props.gift!.onArrive(flight()!.seq));
async function open(): Promise<ReturnType<typeof render>> {
  const view = render(<FlowRoot eventId="christmas" />);
  await screen.findByTestId("christmas-scene-viewport");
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
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  scene.props = {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the gift button (MFW-175)", () => {
  it("GB1 a 44 px button, only in the Christmas shared world with a scene", async () => {
    await open();
    expect(button()).toHaveClass("min-h-11", "min-w-11");
    act(() => useUIStore.getState().dispatch({ type: "START_CREATE" }));
    expect(screen.queryByTestId("gift-wish")).toBeNull();
    expect(scene.props.gift).toBeUndefined();
    cleanup();
    useUIStore.setState(useUIStore.getInitialState(), true);
    useDeviceStore.setState({ webglAvailable: false });
    render(<FlowRoot eventId="christmas" />);
    expect(screen.queryByTestId("gift-wish")).toBeNull();
    cleanup();
    useDeviceStore.setState({ webglAvailable: true, profiled: false });
    render(<FlowRoot eventId="new_year" />);
    expect(screen.queryByTestId("gift-wish")).toBeNull();
  });

  it("GB2 leads to someone's wish, and the ordinary bubble with its report control opens on arrival; the next press opens another", async () => {
    stream({ 1: [ornament(1, 0), ornament(1, 1), ornament(1, 2, { publicWishText: null })] });
    await open();
    await press();
    expect(phase()).toBe("flying");
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(bubble()).toBeNull();
    const first = flight()!;
    arrive();
    expect(phase()).toBe("idle");
    expect(flight()).toBeNull();
    expect(bubble()).toBeInTheDocument();
    expect(scene.props.ornamentInspect!.bubbleId).toBe(first.id);
    await screen.findByText(first.id === uuid(1, 0) ? wishOf(1, 0) : wishOf(1, 1));
    expect(screen.getByLabelText("รายงาน")).toBeInTheDocument();

    await press();
    expect(bubble()).toBeNull();
    expect(flight()!.id).not.toBe(first.id);
    expect([uuid(1, 0), uuid(1, 1)]).toContain(flight()!.id);
    expect(creationCalls()).toEqual([]);
  });

  it("GB3 never an own ornament, a reported one, one without a public wish or one the tree cannot draw", async () => {
    vi.spyOn(getReportSession(), "hasReported").mockImplementation((id) => id === uuid(1, 1));
    localStorage.setItem(
      "mfw:myCreations:v1",
      JSON.stringify([{ id: uuid(1, 0), eventId: "christmas", zoneId: 1, createdAt: new Date().toISOString(), expiresAt: "2099-01-20T00:00:00.000Z" }]),
    );
    const spline = { mode: "SPLINE_PATH", laneId: 1, spawnProgress: 0, speedFactor: 0, lateralOffset: 0 };
    stream({
      1: [ornament(1, 0), ornament(1, 1), ornament(1, 2, { publicWishText: null }), ornament(1, 3, { coord: spline }), ornament(1, 4, { appearance: { design: "?" } }), ornament(1, 5)],
    });
    await open();
    for (let i = 0; i < 4; i++) {
      await press();
      expect(flight()!.id).toBe(uuid(1, 5));
      arrive();
    }
    stream({ 1: [ornament(1, 0), ornament(1, 1), ornament(1, 2, { publicWishText: null })] });
    await press();
    expect(flight()).toBeNull();
    expect(screen.getAllByText(CHRISTMAS_GIFT_COPY.empty)).toHaveLength(2);
  });

  it("GB4 a tall tree: asks the public zone endpoint for a few bands at most, and hands the band over instead of asking twice", async () => {
    stream({ 40: [] }, 40);
    fetchMock.mockImplementation(async (url) => bandBody(url, () => []));
    await open();
    await press();
    await screen.findAllByText(CHRISTMAS_GIFT_COPY.empty);
    expect(creationCalls()).toHaveLength(GIFT_WISH.maxZoneLoads);
    expect(new Set(creationCalls()).size).toBe(GIFT_WISH.maxZoneLoads);
    for (const url of creationCalls()) expect(url).toMatch(/^\/api\/creations\?event=christmas&zone=\d+$/);

    fetchMock.mockClear();
    fetchMock.mockImplementation(async (url) => bandBody(url, (zone) => [ornament(zone, 0)]));
    await press();
    await waitFor(() => expect(phase()).toBe("flying"));
    expect(creationCalls()).toHaveLength(1);
    const { zoneId, id } = flight()!;
    expect(zones.showLoadedZone).toHaveBeenCalledTimes(1);
    expect(zones.showLoadedZone).toHaveBeenCalledWith(zoneId, [ornament(zoneId, 0)]);
    expect(zones.loadZone).not.toHaveBeenCalled();
    arrive();
    expect(scene.props.ornamentInspect!.bubbleId).toBe(id);
  });

  it("GB5 busy while a band loads: presses are not kept; the visitor taking the camera, or leaving, ends the search and its request", async () => {
    stream({ 40: [] }, 40);
    const answers: (() => void)[] = [];
    const signals: AbortSignal[] = [];
    fetchMock.mockImplementation((url, init) => {
      signals.push(init!.signal!);
      return new Promise((resolve) => answers.push(() => resolve(bandBody(url, (zone) => [ornament(zone, 0)]))));
    });
    const view = await open();
    await press();
    expect(phase()).toBe("loading");
    expect(button()).toHaveAttribute("aria-busy", "true");
    await press();
    await press();
    expect(answers).toHaveLength(1);
    expect(phase()).toBe("loading");
    act(() => scene.props.gift!.onCancel());
    expect(phase()).toBe("idle");
    expect(signals[0].aborted).toBe(true);
    await act(async () => answers[0]());
    expect(phase()).toBe("idle");
    expect(flight()).toBeNull();
    expect(zones.showLoadedZone).not.toHaveBeenCalled();
    expect(screen.queryByText(CHRISTMAS_GIFT_COPY.failed)).toBeNull();

    await press();
    view.unmount();
    expect(signals[1].aborted).toBe(true);
  });

  it("GB6 a second press, a drag (onCancel), starting an ornament or opening another one ends the flight; no bubble opens later", async () => {
    stream({ 1: [ornament(1, 0), ornament(1, 1), ornament(1, 2)] });
    await open();
    const ends: Record<string, () => void> = {
      "second press": () => fireEvent.click(button()),
      drag: () => act(() => scene.props.gift!.onCancel()),
      "start an ornament": () => act(() => useUIStore.getState().dispatch({ type: "START_CREATE" })),
    };
    for (const [name, end] of Object.entries(ends)) {
      await press();
      const { onArrive, flight: led } = scene.props.gift!;
      expect(led, name).not.toBeNull();
      end();
      expect(scene.props.gift?.flight ?? null, name).toBeNull();
      act(() => onArrive(led!.seq));
      expect(bubble(), name).toBeNull();
    }
    act(() => useUIStore.getState().dispatch({ type: "CANCEL_CREATE" }));
    expect(phase()).toBe("idle");

    await press();
    const { onArrive, flight: led } = scene.props.gift!;
    const other = [uuid(1, 0), uuid(1, 1), uuid(1, 2)].find((id) => id !== led!.id)!;
    act(() => scene.props.ornamentInspect!.onOrnamentTapped(other));
    act(() => onArrive(led!.seq));
    expect(scene.props.ornamentInspect!.bubbleId).toBe(other);
  });

  it("GB7 the ornament vanished, closed or was reported on the way: it ends quietly", async () => {
    const report = vi.spyOn(getReportSession(), "hasReported");
    const all = [ornament(1, 0)];
    await open();
    const changes: Record<string, () => void> = {
      vanished: () => stream({ 1: [] }),
      closed: () => stream({ 1: [ornament(1, 0, { publicWishText: null })] }),
      "zone dropped": () => useWorldStore.setState({ streamedZoneItems: {} }),
      reported: () => report.mockReturnValue(true),
    };
    for (const [name, change] of Object.entries(changes)) {
      act(() => stream({ 1: all }));
      await press();
      expect(flight(), name).not.toBeNull();
      act(change);
      arrive();
      expect(bubble(), name).toBeNull();
      expect(phase(), name).toBe("idle");
      expect(screen.queryByText(CHRISTMAS_GIFT_COPY.empty), name).toBeNull();
    }
  });

  it("GB8 nothing to open: one short line in the step panel, one announcement, gone after a while", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stream({ 1: [] });
    await open();
    await press();
    const shown = screen.getAllByText(CHRISTMAS_GIFT_COPY.empty);
    expect(shown).toHaveLength(2);
    expect(shown.filter((el) => el.closest("[role=status], [aria-live]") !== null)).toHaveLength(1);
    expect(shown.filter((el) => el.closest('[data-overlay-slot="panel"]') !== null)).toHaveLength(1);
    act(() => vi.advanceTimersByTime(GIFT_WISH.messageMs));
    expect(screen.queryByText(CHRISTMAS_GIFT_COPY.empty)).toBeNull();
  });

  it("GB9 a failure or no answer in time has its own line; a world that did not load too", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    await press();
    expect(screen.getAllByText(CHRISTMAS_GIFT_COPY.failed)).toHaveLength(2);
    act(() => stream({ 40: [] }, 40));
    fetchMock.mockImplementation(async () => new Response(null, { status: 500 }));
    await press();
    await waitFor(() => expect(screen.getAllByText(CHRISTMAS_GIFT_COPY.failed)).toHaveLength(2));
    fetchMock.mockImplementation((_, init) => new Promise((__, reject) => init!.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
    await press();
    expect(phase()).toBe("loading");
    expect(screen.queryByText(CHRISTMAS_GIFT_COPY.failed)).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(GIFT_WISH.timeoutMs));
    expect(phase()).toBe("idle");
    expect(screen.getAllByText(CHRISTMAS_GIFT_COPY.failed)).toHaveLength(2);
  });

  it("GB10 only a public id, zone and count reach the scene, and nothing is stored or logged (invariant C)", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    const secrets = { ownerToken: "tok-SECRET", owner_token_hash: "hash-SECRET", private_wish_text: "priv-SECRET" };
    stream({ 1: [ornament(1, 0, secrets)] });
    await open();
    const stored = JSON.stringify({ ...localStorage });
    await press();
    expect(flight()).toStrictEqual({ id: uuid(1, 0), zoneId: 1, seq: 1 });
    arrive();
    await screen.findByText(wishOf(1, 0));
    expect(document.body.innerHTML).not.toMatch(/SECRET|owner_?token|private_wish/i);
    expect(JSON.stringify({ ...localStorage })).toBe(stored);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
