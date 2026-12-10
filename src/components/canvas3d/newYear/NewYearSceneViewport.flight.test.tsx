import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { NEW_YEAR_SEND_GHOST_NAME } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { InteractionMode } from "@/core/interaction";
import {
  INITIAL_RITUAL_STATE,
  transitionRitual,
  type RitualEvent,
  type RitualState,
  type SavedRelease,
} from "@/core/ritual/ritualStateMachine";
import { skySlots } from "@/core/world/constellationSky";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

/* MFW-142: the star flight in the viewport — a server move to a new zone grows the sky; the ghost mesh stays until the stream has the star. */

const r3f = vi.hoisted(() => ({ useFrame: vi.fn() }));
vi.mock("@react-spring/three", () => {
  throw new Error("the New Year viewport must not use a spring");
});
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: {
    children?: React.ReactNode;
    "aria-label"?: string;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas", "aria-label": props["aria-label"] }, props.children);
  }
  return {
    Canvas,
    useFrame: r3f.useFrame,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});
vi.mock("@/components/models/newYear/starDesignLoader", () => ({
  loadStarDesign: () => new Promise<never>(() => {}),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => ({ setCurrentStretch: vi.fn(), setStreamRadius: vi.fn() }) }));

const S = skySlots(NEW_YEAR_SKY);
const flush = () => act(async () => {});
const section = () => screen.getByLabelText(NEW_YEAR_SCENE_SECTION_LABEL);
const GHOST_SELECTOR = `primitive[name="${NEW_YEAR_SEND_GHOST_NAME}"]`;

function star(id: string, zone: number, slot: number): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design: "star_classic_01" },
    coord: { ...S[slot] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const saved = (zoneId: number, slot: number): SavedRelease => ({
  id: "own-1",
  zoneId,
  coord: { ...S[slot] },
  createdAtMs: 0,
  serverClockOffsetMs: 0,
  movedByServer: false,
});
const fold = (events: RitualEvent[]): RitualState => events.reduce(transitionRitual, INITIAL_RITUAL_STATE);
const started: RitualEvent[] = [
  { type: "RELEASE_STARTED", attempt: 1, origin: { kind: "send", candidate: S[11] } },
  { type: "LANDING_RESOLVED", attempt: 1, landing: S[11], collided: false },
];
const dispatch = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));

const mount = (mode: InteractionMode) => render(<NewYearSceneViewport mode={mode} />);

beforeEach(() => {
  useDeviceStore.setState(
    { ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH", reducedMotion: true },
    true,
  );
  useWorldStore.setState(
    {
      ...useWorldStore.getInitialState(),
      zoneCount: 6,
      currentZoneId: 6,
      streamedZoneItems: { 6: Array.from({ length: 10 }, (_, i) => star(`z6-${i}`, 6, i)) },
    },
    true,
  );
  useUIStore.setState({ ...useUIStore.getInitialState() }, true);
});
afterEach(cleanup);

describe("NewYearSceneViewport star flight (MFW-142)", () => {
  it("SFL18 sending in zone 6 with the server saving zone 7 holds zone 7 and grows the displayed sky; the store is untouched", async () => {
    mount("RITUAL_RELEASE");
    await flush();
    expect(section().dataset.sendZone).toBe("6");
    for (const e of started) dispatch(e);
    dispatch({ type: "SAVED", attempt: 1, saved: { ...saved(7, 3), movedByServer: true } });
    await flush();
    const el = section();
    expect(el.dataset.sendZone).toBe("7");
    expect(el.dataset.sendZoneVirtual).toBe("true");
    expect(el.dataset.skyZoneCount).toBe("7");
    expect(el.dataset.skyCurrentZone).toBe("7");
    expect(useWorldStore.getState().zoneCount).toBe(6);
    expect(useUIStore.getState().ritual.phase).toBe("RELEASED");
  });

  it("SFL19 in WORLD_EXPLORE the ghost mesh draws the saved star until the stream holds it", async () => {
    useUIStore.setState({ ritual: fold([...started, { type: "TOUCHED_DOWN", attempt: 1 }, { type: "SAVED", attempt: 1, saved: saved(6, 20) }, { type: "SETTLED", attempt: 1 }]) });
    const { container } = mount("WORLD_EXPLORE");
    await flush();
    expect(useUIStore.getState().ritual.phase).toBe("RELEASED");
    expect(container.querySelectorAll(GHOST_SELECTOR)).toHaveLength(1);
    act(() =>
      useWorldStore.setState({
        streamedZoneItems: { 6: [...Array.from({ length: 10 }, (_, i) => star(`z6-${i}`, 6, i)), star("own-1", 6, 20)] },
      }),
    );
    await flush();
    expect(container.querySelector(GHOST_SELECTOR)).toBeNull();
  });
});
