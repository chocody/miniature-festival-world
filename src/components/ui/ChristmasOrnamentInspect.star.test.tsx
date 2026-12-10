import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { DISPLAY_NAME_FALLBACK } from "@/config/wish.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { registerOwnedCreationPredicate } from "@/services/auth/ownedCreationHint";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { ChristmasOrnamentInspectOverlay, useChristmasOrnamentInspect, type ChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";
import { EventCopyProvider } from "./EventCopyContext";
import { findInspectedStar } from "./inspectedCreation";

/* MFW-145: the reused overlay with findInspectedStar shows the star bubble and popup (public data only, invariant C). */

const revealMock = vi.hoisted(() => ({ reveal: vi.fn() }));
vi.mock("@/services/api/ownerWishClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api/ownerWishClient")>();
  return { ...actual, getOwnerWishRevealer: () => ({ reveal: revealMock.reveal }) };
});

const OWN = "0b6f1c3e-2222-4c2a-9d7e-000000000001";
const OTHER_OPEN = "0b6f1c3e-2222-4c2a-9d7e-000000000002";
const OTHER_CLOSED = "0b6f1c3e-2222-4c2a-9d7e-000000000003";
const ORNAMENT = "0b6f1c3e-2222-4c2a-9d7e-000000000004";
const WISH = "สวัสดีปีใหม่ ขอให้โชคดี";
const SECRETS = { ownerToken: "tok-SECRET", owner_token: "rawtok-SECRET", owner_token_hash: "hash-SECRET", private_wish_text: "priv-SECRET" };

function star(id: string, design: string, wish: string | null, extra: Record<string, unknown> = {}): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: 2,
    appearance: { design },
    coord: { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 },
    publicWishText: wish,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2027-01-28T00:00:00.000Z",
    displayName: null,
    ...extra,
  } as PublicCreation;
}
function seedStore(extra: Record<string, unknown> = {}) {
  useWorldStore.setState({
    streamedZoneItems: {
      2: [
        star(OWN, "star_sparkle_01", null, extra),
        star(OTHER_OPEN, "star_classic_01", WISH, extra),
        star(OTHER_CLOSED, "star_sparkle_01", null, extra),
        star(ORNAMENT, "ball_01", WISH, extra),
      ],
    },
  });
}

const committed: { current: ChristmasOrnamentInspect | null } = { current: null };
function Harness() {
  const inspect = useChristmasOrnamentInspect(true);
  useEffect(() => {
    committed.current = inspect;
  });
  return (
    <div data-testid="harness">
      {inspect.tapped !== null && (
        <ChristmasOrnamentInspectOverlay
          eventId="new_year"
          tapped={inspect.tapped}
          bubbleRef={inspect.bubbleRef}
          onClose={inspect.close}
          onBubbleChange={inspect.reportBubble}
          findInspected={findInspectedStar}
        />
      )}
    </div>
  );
}
const renderHarness = () =>
  render(
    <EventCopyProvider eventId="new_year">
      <Harness />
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
});

describe("star inspect overlay (MFW-145)", () => {
  it("OS1 another person's open star shows the bubble with the wish and ไม่ระบุชื่อ; no dialog", async () => {
    seedStore();
    renderHarness();
    tap(OTHER_OPEN);
    const bubble = screen.getByTestId("wish-bubble");
    await screen.findByText(WISH);
    expect(bubble).toHaveTextContent(DISPLAY_NAME_FALLBACK);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("OS2 an own star opens the popup with its design thumbnail and the owner switch; no bubble", () => {
    seedStore();
    renderHarness();
    tap(OWN);
    const dialog = screen.getByRole("dialog", { name: NEW_YEAR_COPY.inspect.dialogTitle });
    const img = screen.getByTestId("inspect-design");
    expect(dialog).toContainElement(img);
    expect(img).toHaveAttribute("data-design-id", "star_sparkle_01");
    expect(screen.getByRole("switch")).toBeInTheDocument();
    expect(screen.queryByTestId("wish-bubble")).toBeNull();
  });

  it("OS3 another person's closed star shows nothing and the tap ends", () => {
    seedStore();
    renderHarness();
    tap(OTHER_CLOSED);
    expect(screen.getByTestId("harness")).toBeEmptyDOMElement();
    expect(committed.current!.tapped).toBeNull();
  });

  it("OS4 the reveal calls the revealer with the id only; the text is in no store (invariant C)", async () => {
    revealMock.reveal.mockResolvedValue({ kind: "revealed", wishText: "SECRET-PRIVATE" });
    seedStore();
    renderHarness();
    tap(OWN);
    fireEvent.click(screen.getByRole("button", { name: NEW_YEAR_COPY.ownerWish.reveal }));
    expect(await screen.findByText("SECRET-PRIVATE")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("SECRET-PRIVATE");
    expect(revealMock.reveal).toHaveBeenCalledTimes(1);
    expect(revealMock.reveal.mock.calls[0]).toEqual([OWN]);
    for (const state of [useWorldStore.getState(), useUIStore.getState(), useBuilderStore.getState()]) {
      expect(JSON.stringify(state)).not.toContain("SECRET-PRIVATE");
    }
  });

  it("OS5 secret keys on store items never reach the DOM, after the bubble and after the popup (invariant C)", async () => {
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

  it("OS6 an item with an ornament appearance shows nothing", () => {
    seedStore();
    renderHarness();
    tap(ORNAMENT);
    expect(screen.getByTestId("harness")).toBeEmptyDOMElement();
    expect(committed.current!.tapped).toBeNull();
  });
});
