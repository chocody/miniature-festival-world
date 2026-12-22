import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_TREE_BAND_METRICS as M } from "@/components/canvas3d/christmas/christmasCamera";
import { CHRISTMAS_COPY, CHRISTMAS_TREE_RAIL_COPY as COPY } from "@/config/events/christmas.copy";
import { bandFocusDepth } from "@/core/camera/treeRig";
import { createTreeTravelView, registerTreeTravel, reportTreeTravelView, type TreeTravel } from "@/core/camera/treeTravel";
import type { MyCreationEntry } from "@/services/auth/myCreationsVault";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { EventCopyProvider } from "./EventCopyContext";
import { TREE_RAIL_CLASSES, TreeRail } from "./TreeRail";
import { railDepth, railShare, TREE_RAIL_SLOP_PX } from "./treeRailModel";
import { VerticalZoneNavigator } from "./VerticalZoneNavigator";

const N = 40;
/** The rail in client px. */
const TOP = 100;
const HEIGHT = 200;
const HALF_VIEW = 6;
const FRAME_BAND = 30;

const entry = (zoneId: number): MyCreationEntry => ({
  id: `00000000-0000-4000-8000-${String(zoneId).padStart(12, "0")}`,
  eventId: "christmas",
  zoneId,
  createdAt: "2026-12-01T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
});
const vaultOf = (bands: number[]) => ({ list: () => bands.map(entry), subscribe: () => () => {} });

function fakeTravel() {
  const state = createTreeTravelView();
  const look = (depth: number, band: number) => reportTreeTravelView(state, depth, depth - HALF_VIEW, depth + HALF_VIEW, band);
  look(bandFocusDepth(M, N, FRAME_BAND), FRAME_BAND);
  const calls = { hold: vi.fn(), release: vi.fn(), flyTo: vi.fn() };
  const travel: TreeTravel = {
    metrics: M,
    view: state.view,
    destination: () => state.view.depth,
    subscribe(l) {
      state.listeners.add(l);
      return () => state.listeners.delete(l);
    },
    ...calls,
  };
  return { travel, look, state, ...calls };
}
const rail = () => screen.getByRole("slider", { name: COPY.label });
const frame = () => screen.getByTestId("band-gauge-thumb");
function show(travel: TreeTravel, { locked = false, own = [] as number[] } = {}) {
  const vault = vaultOf(own);
  const ui = (isLocked: boolean) => <TreeRail travel={travel} locked={isLocked} vault={vault} />;
  const view = render(ui(locked));
  rail().getBoundingClientRect = () =>
    ({ left: 0, top: TOP, right: 44, bottom: TOP + HEIGHT, width: 44, height: HEIGHT, x: 0, y: TOP, toJSON: () => null }) as DOMRect;
  rail().setPointerCapture = vi.fn();
  return { ...view, lock: (l: boolean) => view.rerender(ui(l)) };
}
const yOf = (depth: number) => TOP + railShare(M, N, depth) * HEIGHT;
const depthAt = (y: number) => railDepth(M, N, (y - TOP) / HEIGHT);
const at = (y: number, more = {}) => ({ pointerId: 1, button: 0, clientX: 20, clientY: y, ...more });

beforeEach(() => {
  useWorldStore.setState({ ...INITIAL_WORLD_STATE, eventId: "christmas", zoneStatus: "ready", currentZoneId: FRAME_BAND, zoneCount: N }, true);
});
afterEach(cleanup);

describe("TreeRail (MFW-174)", () => {
  it("TRU1 a Thai vertical slider of 44 px with the own bands as dots", () => {
    const { travel } = fakeTravel();
    show(travel, { own: [3, 30] });
    const el = rail();
    expect(el).toHaveAttribute("aria-orientation", "vertical");
    expect(["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((a) => el.getAttribute(a))).toEqual(["1", String(N), "30"]);
    expect(el).toHaveAttribute("aria-valuetext", `${COPY.value(30, N)} ${COPY.own}`);
    expect(el).toHaveAttribute("tabindex", "0");
    expect(el).toHaveAttribute("data-owned-bands", "3,30");
    for (const c of ["w-11", "touch-none"]) expect(TREE_RAIL_CLASSES.root.split(" ")).toContain(c);
    const marks = screen.getAllByTestId("band-gauge-mark");
    expect(marks.map((m) => m.dataset.band)).toEqual(["3", "30"]);
    expect(parseFloat(marks[0].style.top)).toBeCloseTo(railShare(M, N, bandFocusDepth(M, N, 3)) * 100, 1);
    expect(el.outerHTML).not.toContain(entry(3).id);
  });

  it("TRU2 the frame and the value follow the camera without a React render", () => {
    const { travel, look, state } = fakeTravel();
    const { unmount } = show(travel, { own: [3] });
    const before = frame().style.top;
    look(bandFocusDepth(M, N, 3), 3); // outside act: only the DOM writes run
    expect(parseFloat(frame().style.top)).toBeLessThan(parseFloat(before));
    expect(rail()).toHaveAttribute("aria-valuenow", "3");
    expect(rail()).toHaveAttribute("data-band", "3");
    expect(rail()).toHaveAttribute("aria-valuetext", `${COPY.value(3, N)} ${COPY.own}`);
    look(0, 1);
    expect(frame().style.top).toBe("0%");
    // A render for another reason keeps the camera's band, not the store's.
    act(() => useWorldStore.setState({ zoneCount: N + 1 }));
    expect(rail()).toHaveAttribute("aria-valuenow", "1");
    unmount();
    expect(state.listeners.size).toBe(0);
  });

  it("TRU3 a drag of the frame holds the camera at the finger all the way and lets go once at the end, outside the rail too", () => {
    const { travel, hold, release, flyTo } = fakeTravel();
    show(travel);
    release.mockClear();
    const depth = bandFocusDepth(M, N, FRAME_BAND);
    const from = yOf(depth) + 3; // not the middle: the frame must not jump to the finger
    fireEvent.pointerDown(rail(), at(from));
    expect(rail().setPointerCapture).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(rail(), at(from - TREE_RAIL_SLOP_PX));
    expect(hold).not.toHaveBeenCalled();
    for (const dy of [-20, -60, -90]) {
      fireEvent.pointerMove(rail(), at(from + dy, { clientX: 300 }));
      const [to, fly] = hold.mock.lastCall!;
      expect(to).toBeCloseTo(depth + depthAt(from + dy) - depthAt(from), 9);
      expect(fly).toBe(false);
    }
    expect(release).not.toHaveBeenCalled();
    fireEvent.pointerUp(rail(), at(from - 90, { clientX: 300 }));
    fireEvent.lostPointerCapture(rail(), at(from - 90));
    expect(release).toHaveBeenCalledTimes(1);
    expect(flyTo).not.toHaveBeenCalled();
    fireEvent.pointerMove(rail(), at(from));
    expect(hold).toHaveBeenCalledTimes(3);
  });

  it("TRU4 a drag that starts beside the frame brings it to the finger; a tap flies to its place", () => {
    const { travel, hold, release, flyTo } = fakeTravel();
    show(travel);
    release.mockClear();
    fireEvent.pointerDown(rail(), at(TOP + 40));
    fireEvent.pointerMove(rail(), at(TOP + 50));
    expect(hold.mock.lastCall![0]).toBeCloseTo(depthAt(TOP + 50), 9);
    fireEvent.pointerUp(rail(), at(TOP + 50));
    expect(flyTo).not.toHaveBeenCalled();
    hold.mockClear();
    fireEvent.pointerDown(rail(), at(TOP + 80));
    fireEvent.pointerMove(rail(), at(TOP + 81));
    fireEvent.pointerUp(rail(), at(TOP + 81));
    expect(hold).not.toHaveBeenCalled();
    expect(flyTo).toHaveBeenCalledTimes(1);
    expect(flyTo.mock.lastCall![0]).toBeCloseTo(depthAt(TOP + 81), 9);
  });

  it("TRU5 a cancelled press lets go and is no tap; a second finger or another button changes nothing", () => {
    const { travel, hold, release, flyTo } = fakeTravel();
    show(travel);
    release.mockClear();
    fireEvent.pointerDown(rail(), at(TOP + 40, { button: 2 }));
    fireEvent.pointerMove(rail(), at(TOP + 90));
    expect(hold).not.toHaveBeenCalled();
    fireEvent.pointerDown(rail(), at(TOP + 40));
    fireEvent.pointerDown(rail(), at(TOP + 150, { pointerId: 2 }));
    fireEvent.pointerMove(rail(), at(TOP + 180, { pointerId: 2 }));
    fireEvent.pointerUp(rail(), at(TOP + 180, { pointerId: 2 }));
    expect(hold).not.toHaveBeenCalled();
    fireEvent.pointerMove(rail(), at(TOP + 60));
    expect(hold).toHaveBeenCalledTimes(1);
    fireEvent.pointerCancel(rail(), at(TOP + 60));
    expect(release).toHaveBeenCalledTimes(1);
    expect(flyTo).not.toHaveBeenCalled();
  });

  it("TRU6 the keys hold while they are down and let go on key up or blur; other keys stay the page's", () => {
    const { travel, hold, release } = fakeTravel();
    show(travel);
    release.mockClear();
    const key = (k: string, more = {}) => fireEvent.keyDown(rail(), { key: k, ...more });
    expect(key("ArrowUp")).toBe(false); // the page does not scroll
    expect(hold).toHaveBeenLastCalledWith(bandFocusDepth(M, N, FRAME_BAND - 1), true);
    expect(release).not.toHaveBeenCalled();
    fireEvent.keyUp(rail(), { key: "ArrowUp" });
    expect(release).toHaveBeenCalledTimes(1);
    key("Home");
    expect(hold).toHaveBeenLastCalledWith(bandFocusDepth(M, N, 1), true);
    fireEvent.blur(rail());
    expect(release).toHaveBeenCalledTimes(2);
    key("End");
    expect(hold).toHaveBeenLastCalledWith(bandFocusDepth(M, N, N), true);
    hold.mockClear();
    expect(key("Tab")).toBe(true);
    expect(key("ArrowUp", { altKey: true })).toBe(true);
    expect(hold).not.toHaveBeenCalled();
  });

  it("TRU7 locked: no input and no tab stop; locking or leaving in the middle of a drag lets go", () => {
    const { travel, hold, release, flyTo } = fakeTravel();
    const { lock, unmount } = show(travel);
    release.mockClear();
    fireEvent.pointerDown(rail(), at(TOP + 40));
    fireEvent.pointerMove(rail(), at(TOP + 60));
    lock(true);
    expect(release).toHaveBeenCalledTimes(1);
    hold.mockClear();
    fireEvent.pointerMove(rail(), at(TOP + 90));
    fireEvent.pointerUp(rail(), at(TOP + 90));
    fireEvent.pointerDown(rail(), at(TOP + 40));
    fireEvent.pointerUp(rail(), at(TOP + 40));
    fireEvent.keyDown(rail(), { key: "Home" });
    expect(hold).not.toHaveBeenCalled();
    expect(flyTo).not.toHaveBeenCalled();
    expect(rail()).toHaveAttribute("aria-disabled", "true");
    expect(rail()).toHaveAttribute("tabindex", "-1");
    lock(false);
    fireEvent.pointerDown(rail(), at(TOP + 40));
    fireEvent.pointerMove(rail(), at(TOP + 60));
    release.mockClear();
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe("VerticalZoneNavigator with a tree to travel (MFW-174)", () => {
  it("TRU8 shows the rail only while a scene offers its tree, else the gauge; the lock and both buttons stay", () => {
    const { travel } = fakeTravel();
    render(
      <EventCopyProvider eventId="christmas">
        <VerticalZoneNavigator pagination={{ jumpBy: vi.fn(), retry: vi.fn() }} />
      </EventCopyProvider>,
    );
    expect(screen.getByRole("meter")).toBeInTheDocument();
    let unregister = () => {};
    act(() => void (unregister = registerTreeTravel(travel)));
    expect(screen.queryByRole("meter")).toBeNull();
    expect(rail()).not.toHaveAttribute("aria-disabled");
    act(() => useWorldStore.setState({ verticalTravelLocked: true }));
    expect(rail()).toHaveAttribute("aria-disabled", "true");
    const { up, down } = CHRISTMAS_COPY.zoneNav.vertical!;
    for (const name of [up, down]) expect(screen.getByRole("button", { name })).toBeDisabled();
    act(() => unregister());
    expect(screen.getByRole("meter")).toBeInTheDocument();
  });
});
