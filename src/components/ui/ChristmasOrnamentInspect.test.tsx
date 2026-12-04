import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { WISH_BUBBLE_TIMING } from "@/config/inspect.config";
import { DISPLAY_NAME_FALLBACK } from "@/config/wish.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { registerOwnedCreationPredicate } from "@/services/auth/ownedCreationHint";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { ChristmasOrnamentInspectOverlay, useChristmasOrnamentInspect, type ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";
import { EventCopyProvider } from "./EventCopyContext";

const revealMock = vi.hoisted(() => ({ reveal: vi.fn() }));
vi.mock("@/services/api/ownerWishClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api/ownerWishClient")>();
  return { ...actual, getOwnerWishRevealer: () => ({ reveal: revealMock.reveal }) };
});

const OWN = "0b6f1c3e-1111-4c2a-9d7e-000000000001";
const OTHER_OPEN = "0b6f1c3e-1111-4c2a-9d7e-000000000002";
const OTHER_CLOSED = "0b6f1c3e-1111-4c2a-9d7e-000000000003";
const WISH = "ขอให้สุขสันต์วันคริสต์มาส";

function ornament(id: string, design: string, wish: string | null, extra: Record<string, unknown> = {}): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId: 2,
    appearance: { design },
    coord: { mode: "CYLINDRICAL_SURFACE", tierId: 2, angleDeg: 30, heightRatio: 0.5 },
    publicWishText: wish,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
    ...extra,
  } as PublicCreation;
}

const SECRETS = { ownerToken: "tok-SECRET", owner_token_hash: "hash-SECRET", private_wish_text: "priv-SECRET" };
function seedStore(extra: Record<string, unknown> = {}) {
  useWorldStore.setState({
    streamedZoneItems: {
      1: [ornament("band1-a", "ball_01", "x", extra)],
      2: [ornament(OWN, "star_01", null, extra), ornament(OTHER_OPEN, "bell_01", WISH, extra), ornament(OTHER_CLOSED, "gift_01", null, extra)],
    },
  });
}

/** The hook's last committed result (written in an effect; act flushes it). */
const committed: { current: ChristmasOrnamentInspect | null } = { current: null };
function Harness({ enabled }: { readonly enabled: boolean }) {
  const inspect = useChristmasOrnamentInspect(enabled);
  useEffect(() => {
    committed.current = inspect;
  });
  return (
    <div data-testid="harness">
      {inspect.tapped !== null && (
        <ChristmasOrnamentInspectOverlay
          eventId="christmas"
          tapped={inspect.tapped}
          bubbleRef={inspect.bubbleRef}
          onClose={inspect.close}
          onBubbleChange={inspect.reportBubble}
        />
      )}
    </div>
  );
}
const renderHarness = (enabled = true) =>
  render(
    <EventCopyProvider eventId="christmas">
      <Harness enabled={enabled} />
    </EventCopyProvider>,
  );
const rerenderWith = (rerender: (ui: ReactElement) => void, enabled: boolean) =>
  rerender(
    <EventCopyProvider eventId="christmas">
      <Harness enabled={enabled} />
    </EventCopyProvider>,
  );
const tap = (id: string) => act(() => committed.current!.scene!.onOrnamentTapped(id));

let unregister: (() => void) | null = null;
beforeEach(() => {
  committed.current = null;
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, reducedMotion: false }, true);
  unregister = registerOwnedCreationPredicate((id) => id === OWN);
  revealMock.reveal.mockReset();
});
afterEach(() => {
  cleanup();
  unregister?.();
  unregister = null;
  vi.useRealTimers();
});

describe("useChristmasOrnamentInspect (MFW-112)", () => {
  it("OV1 disabled → no scene prop; enabled → a scene prop whose onOrnamentTapped keeps its identity", () => {
    const { rerender } = renderHarness(false);
    expect(committed.current!.scene).toBeUndefined();
    rerenderWith(rerender, true);
    const first = committed.current!.scene!.onOrnamentTapped;
    expect(committed.current!.scene!.bubbleId).toBeNull();
    rerenderWith(rerender, true);
    expect(committed.current!.scene!.onOrnamentTapped).toBe(first);
    seedStore();
    tap(OTHER_CLOSED);
    expect(committed.current!.scene!.onOrnamentTapped).toBe(first);
  });

  it("OV2 a tap sets tapped and the bubble id; the same id again raises seq by 1", () => {
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    expect(committed.current!.tapped).toEqual({ id: OTHER_OPEN, seq: 1 });
    expect(committed.current!.scene!.bubbleId).toBe(OTHER_OPEN);
    tap(OTHER_OPEN);
    expect(committed.current!.tapped).toEqual({ id: OTHER_OPEN, seq: 2 });
  });

  it("OV3 enabled → disabled clears the tap (hang mode) and the overlay renders nothing", () => {
    seedStore();
    const { rerender } = renderHarness();
    tap(OTHER_OPEN);
    expect(screen.getByTestId("wish-bubble")).toBeInTheDocument();
    rerenderWith(rerender, false);
    expect(committed.current!.tapped).toBeNull();
    expect(committed.current!.scene).toBeUndefined();
    expect(screen.getByTestId("harness")).toBeEmptyDOMElement();
    rerenderWith(rerender, true);
    expect(committed.current!.tapped).toBeNull();
  });
});

describe("ChristmasOrnamentInspectOverlay (MFW-112)", () => {
  it("OV4 another person's open ornament shows the bubble with the wish and ไม่ระบุชื่อ; no dialog", async () => {
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    const bubble = screen.getByTestId("wish-bubble");
    await screen.findByText(WISH);
    expect(bubble).toHaveTextContent(DISPLAY_NAME_FALLBACK);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("OV5 an own ornament opens the popup with its design thumbnail and the owner switch; no bubble", () => {
    seedStore();
    renderHarness();
    tap(OWN);
    const dialog = screen.getByRole("dialog", { name: CHRISTMAS_COPY.inspect.dialogTitle });
    const img = screen.getByTestId("inspect-design");
    expect(dialog).toContainElement(img);
    expect(img).toHaveAttribute("data-design-id", "star_01");
    expect(img.style.backgroundImage).toContain("/ui/ornament-designs/star_01.png");
    expect(screen.getByRole("switch")).toBeInTheDocument();
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
  });

  it("OV6 another person's closed ornament shows nothing", () => {
    seedStore();
    renderHarness();
    tap(OTHER_CLOSED);
    expect(screen.getByTestId("harness")).toBeEmptyDOMElement();
  });

  it("OV10 an id that is not in the store shows nothing and ends the tap", () => {
    seedStore();
    renderHarness();
    tap("0b6f1c3e-1111-4c2a-9d7e-0000000000ff");
    expect(screen.getByTestId("harness")).toBeEmptyDOMElement();
    expect(committed.current!.tapped).toBeNull();
    expect(committed.current!.scene!.bubbleId).toBeNull();
  });

  it("OV11 a 'none' tap mounts no anchor and ends the tap: opening that wish later shows no bubble without a new tap", () => {
    seedStore();
    renderHarness();
    tap(OTHER_CLOSED);
    expect(committed.current!.tapped).toBeNull();
    expect(committed.current!.scene!.bubbleId).toBeNull();
    act(() =>
      useWorldStore.setState((s) => ({
        streamedZoneItems: { ...s.streamedZoneItems, 2: s.streamedZoneItems[2].map((x) => (x.id === OTHER_CLOSED ? { ...x, publicWishText: WISH } : x)) },
      })),
    );
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
    expect(committed.current!.scene!.bubbleId).toBeNull();
    tap(OTHER_CLOSED); // a new tap now shows it
    expect(screen.getByTestId("wish-bubble")).toBeInTheDocument();
    expect(committed.current!.scene!.bubbleId).toBe(OTHER_CLOSED);
  });

  it("OV12 the own popup mounts no anchor; switching from a bubble to the popup clears the anchor id", () => {
    seedStore();
    renderHarness();
    tap(OWN);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(committed.current!.scene!.bubbleId).toBeNull();
    tap(OTHER_OPEN);
    expect(committed.current!.scene!.bubbleId).toBe(OTHER_OPEN);
    tap(OWN);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(committed.current!.scene!.bubbleId).toBeNull();
  });

  it("OV13 a bubble whose wish closes in the store ends the tap and the anchor id", () => {
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    expect(committed.current!.scene!.bubbleId).toBe(OTHER_OPEN);
    act(() =>
      useWorldStore.setState((s) => ({
        streamedZoneItems: { ...s.streamedZoneItems, 2: s.streamedZoneItems[2].map((x) => (x.id === OTHER_OPEN ? { ...x, publicWishText: null } : x)) },
      })),
    );
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
    expect(committed.current!.tapped).toBeNull();
    expect(committed.current!.scene!.bubbleId).toBeNull();
  });

  it("OV7 the private reveal goes through the revealer with the id only; no store holds the text (invariant C)", async () => {
    revealMock.reveal.mockResolvedValue({ kind: "revealed", wishText: "SECRET-PRIVATE" });
    seedStore();
    renderHarness();
    tap(OWN);
    fireEvent.click(screen.getByRole("button", { name: CHRISTMAS_COPY.ownerWish.reveal }));
    expect(await screen.findByText("SECRET-PRIVATE")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("SECRET-PRIVATE");
    expect(revealMock.reveal).toHaveBeenCalledTimes(1);
    expect(revealMock.reveal.mock.calls[0]).toEqual([OWN]);
    for (const state of [useWorldStore.getState(), useUIStore.getState(), useBuilderStore.getState()]) {
      expect(JSON.stringify(state)).not.toContain("SECRET-PRIVATE");
    }
  });

  it("OV8 secret keys on store items never reach the DOM, after a bubble and after a popup", async () => {
    seedStore(SECRETS);
    renderHarness();
    tap(OTHER_OPEN);
    await screen.findByText(WISH);
    const check = () => {
      const html = document.body.innerHTML;
      for (const [key, value] of Object.entries(SECRETS)) {
        expect(html).not.toContain(key);
        expect(html).not.toContain(value);
      }
    };
    check();
    tap(OWN);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    check();
  });

  it("OV9 reduced motion: never fades, closes after visibleMs", () => {
    vi.useFakeTimers();
    useDeviceStore.setState({ reducedMotion: true });
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    const bubble = screen.getByTestId("wish-bubble");
    expect(bubble).toHaveAttribute("data-motion", "reduced");
    act(() => vi.advanceTimersByTime(WISH_BUBBLE_TIMING.visibleMs - 1));
    expect(bubble).not.toHaveAttribute("data-wish-bubble-phase", "fading");
    expect(committed.current!.tapped).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(committed.current!.tapped).toBeNull();
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
  });

  it("OV9b full motion: fades at visibleMs, closes after visibleMs + fadeMs", () => {
    vi.useFakeTimers();
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    const bubble = screen.getByTestId("wish-bubble");
    expect(bubble).toHaveAttribute("data-motion", "full");
    act(() => vi.advanceTimersByTime(WISH_BUBBLE_TIMING.visibleMs));
    expect(bubble).toHaveAttribute("data-wish-bubble-phase", "fading");
    expect(committed.current!.tapped).not.toBeNull();
    act(() => vi.advanceTimersByTime(WISH_BUBBLE_TIMING.fadeMs));
    expect(committed.current!.tapped).toBeNull();
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
  });
});
