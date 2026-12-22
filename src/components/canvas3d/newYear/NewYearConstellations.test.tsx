import { readFileSync } from "node:fs";
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import type { Material } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { QualityTier } from "@/config/performance.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { skyConstellationEdges } from "@/core/world/skyConstellations";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NewYearConstellations } from "./NewYearConstellations";
import {
  CONSTELLATION_SEGMENTS_USERDATA_KEY,
  CONSTELLATION_ZONE_USERDATA_KEY,
  type ConstellationZoneLines,
} from "./newYearConstellationLines";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));

// MFW-178 turned the lines off on every tier; these tests keep the switch working, so they run with it on.
const tiers = vi.hoisted(() => ({ HIGH: { lines: true }, MEDIUM: { lines: true }, LOW: { lines: false } }));
vi.mock("@/config/events/newYear.constellations.config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/events/newYear.constellations.config")>()),
  NEW_YEAR_CONSTELLATION_TIERS: tiers,
}));

const created = vi.hoisted(() => ({ lines: [] as ConstellationZoneLines[], materials: [] as Material[] }));
vi.mock("./newYearConstellationLines", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearConstellationLines")>();
  return {
    ...actual,
    createConstellationZoneLines: (zoneId: number, material: Material) => {
      const l = actual.createConstellationZoneLines(zoneId, material);
      vi.spyOn(l.mesh.geometry, "dispose");
      if (!created.materials.includes(material)) {
        vi.spyOn(material, "dispose");
        created.materials.push(material);
      }
      created.lines.push(l);
      return l;
    },
  };
});

const SLOTS = skySlots(NEW_YEAR_SKY);
const COORDS: readonly (readonly [number, number])[] = [
  ...SLOTS.map((s) => [s.u, s.v] as const),
  ...Array.from({ length: 24 }, (_, k) => [(((k * 7) % 24) + 1) / 25, (((k * 11) % 24) + 1) / 25] as const),
];

function star(id: string, zone: number, u: number, v: number): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design: "star_classic_01" },
    coord: { mode: "PLANAR_ZONE", u, v },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
/** 80 stars (the zone cap), createdAt all equal, so the age order is by id. */
const fullZone = (z: number) => COORDS.map(([u, v], i) => star(`z${z}-${String(i).padStart(2, "0")}`, z, u, v));
const stream = (zones: number[]) => Object.fromEntries(zones.map((z) => [z, fullZone(z)]));
const setStreamed = (s: Record<number, readonly PublicCreation[]>) => act(() => useWorldStore.setState({ streamedZoneItems: s }));
const setTier = (qualityTier: QualityTier) => act(() => useDeviceStore.setState({ qualityTier }));
const primitives = (c: HTMLElement) => c.querySelectorAll("primitive").length;
const forZone = (z: number) => created.lines.filter((l) => l.zoneId === z);
const positions = (l: ConstellationZoneLines) => Array.from((l.mesh.geometry.getAttribute("position").array as Float32Array).slice(0, 158 * 3));
const geometryDisposals = (l: ConstellationZoneLines) => vi.mocked(l.mesh.geometry.dispose).mock.calls.length;
const materialDisposals = () => created.materials.reduce((n, m) => n + vi.mocked(m.dispose).mock.calls.length, 0);
const segments = (l: ConstellationZoneLines) => l.mesh.userData[CONSTELLATION_SEGMENTS_USERDATA_KEY];

const view = (zoneCount = 6, zone = 6) => <NewYearConstellations zoneCount={zoneCount} zone={zone} />;

beforeEach(() => {
  created.lines.length = 0;
  created.materials.length = 0;
  r3f.invalidate.mockClear();
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH" }, true);
});
afterEach(cleanup);

describe("NewYearConstellations", () => {
  it("NYC1: HIGH mounts one group with one line mesh per zone of the window", async () => {
    await setStreamed(stream([4, 5, 6]));
    const { container } = render(view());
    expect(container.querySelectorAll('group[name="new-year-constellations"]')).toHaveLength(1);
    expect(primitives(container)).toBe(3);
    expect(created.lines.map((l) => l.zoneId).sort()).toEqual([4, 5, 6]);
    for (const l of created.lines) {
      expect(segments(l)).toBe(79);
      expect(l.mesh.geometry.drawRange.count).toBe(158);
      expect(l.mesh.userData[CONSTELLATION_ZONE_USERDATA_KEY]).toBe(l.zoneId);
    }
    const first = skyConstellationEdges(NEW_YEAR_SKY, 6, fullZone(6))[0];
    const p = positions(forZone(6)[0]);
    const a = skyCoordToWorld(NEW_YEAR_SKY, first.from.coord, 6, 6);
    const b = skyCoordToWorld(NEW_YEAR_SKY, first.to.coord, 6, 6);
    expect(p.slice(0, 6)).toEqual([a.x, a.y, a.z, b.x, b.y, b.z].map(Math.fround));
  });

  it("NYC2: LOW mounts and allocates nothing; HIGH to LOW disposes everything once", async () => {
    await setStreamed(stream([4, 5, 6]));
    useDeviceStore.setState({ qualityTier: "LOW" });
    const low = render(view());
    expect(low.container.querySelector("group")).toBeNull();
    expect(primitives(low.container)).toBe(0);
    expect(created.lines).toHaveLength(0);
    low.unmount();

    useDeviceStore.setState({ qualityTier: "HIGH" });
    const { container } = render(view());
    expect(created.lines).toHaveLength(3);
    await setTier("LOW");
    expect(primitives(container)).toBe(0);
    for (const l of created.lines) expect(geometryDisposals(l)).toBe(1);
    expect(materialDisposals()).toBe(1);
  });

  it("NYC3: MEDIUM shows lines for 3 zones", async () => {
    await setStreamed(stream([4, 5, 6]));
    useDeviceStore.setState({ qualityTier: "MEDIUM" });
    const { container } = render(view());
    expect(primitives(container)).toBe(3);
    expect(created.lines).toHaveLength(3);
  });

  it("NYC4: the lines do not depend on the order of the streamed items", async () => {
    await setStreamed({ 6: fullZone(6) });
    const one = render(view());
    const a = positions(forZone(6)[0]);
    one.unmount();
    created.lines.length = 0;
    await setStreamed({ 6: [...fullZone(6)].reverse() });
    render(view());
    expect(positions(forZone(6)[0])).toEqual(a);
  });

  it("NYC5: a zone leaving the window is disposed once; the others are kept", async () => {
    await setStreamed(stream([1, 2, 3, 4, 5, 6]));
    const { rerender } = render(view(6, 6));
    const kept = new Map(created.lines.map((l) => [l.zoneId, l.mesh]));
    expect([...kept.keys()].sort()).toEqual([4, 5, 6]);
    const six = forZone(6)[0];
    rerender(view(6, 3));
    expect(geometryDisposals(six)).toBe(1);
    for (const z of [4, 5]) {
      expect(forZone(z)).toHaveLength(1);
      expect(forZone(z)[0].mesh).toBe(kept.get(z));
      expect(geometryDisposals(forZone(z)[0])).toBe(0);
    }
    for (const z of [1, 2, 3]) expect(forZone(z)).toHaveLength(1);
  });

  it("NYC6: a new star in a zone rewrites the same mesh", async () => {
    const half = fullZone(5).slice(0, 40);
    await setStreamed({ 5: half });
    render(view(6, 5));
    const l = forZone(5)[0];
    expect(segments(l)).toBe(39);
    const count = created.lines.length;
    await setStreamed({ 5: [...half, fullZone(5)[40]] });
    expect(forZone(5)).toHaveLength(1);
    expect(created.lines).toHaveLength(count);
    expect(segments(l)).toBe(40);
  });

  it("NYC7: a new zone count shifts the zone up by one row pitch, same geometry", async () => {
    await setStreamed({ 6: fullZone(6) });
    const { rerender } = render(view(6, 6));
    const l = forZone(6)[0];
    const geometry = l.mesh.geometry;
    const before = positions(l);
    await act(async () => {
      rerender(view(7, 6));
    });
    const after = positions(l);
    expect(l.mesh.geometry).toBe(geometry);
    expect(forZone(6)).toHaveLength(1);
    for (let i = 0; i < before.length; i += 3) {
      expect(after[i]).toBeCloseTo(before[i], 5);
      expect(after[i + 1]).toBeCloseTo(before[i + 1] + NEW_YEAR_SKY.rowPitch, 4);
      expect(after[i + 2]).toBeCloseTo(before[i + 2], 5);
    }
  });

  it("NYC8: under StrictMode the kept lines hold their segments and the real unmount disposes them", async () => {
    await setStreamed(stream([4, 5, 6]));
    const { unmount } = render(<StrictMode>{view()}</StrictMode>);
    const kept = created.lines.filter((l) => segments(l) === 79);
    expect(kept.map((l) => l.zoneId).sort()).toEqual([4, 5, 6]);
    unmount();
    for (const l of kept) expect(geometryDisposals(l)).toBeGreaterThanOrEqual(1);
    expect(materialDisposals()).toBeGreaterThanOrEqual(1);
  });

  it("NYC8b: without StrictMode every geometry and the material are disposed exactly once", async () => {
    await setStreamed(stream([4, 5, 6]));
    const { unmount } = render(view());
    unmount();
    for (const l of created.lines) expect(geometryDisposals(l)).toBe(1);
    expect(materialDisposals()).toBe(1);
  });

  it("NYC9: reduced motion changes nothing", async () => {
    await setStreamed(stream([4, 5, 6]));
    useDeviceStore.setState({ reducedMotion: false });
    const off = render(view());
    const markupOff = off.container.innerHTML;
    const posOff = created.lines.map(positions);
    off.unmount();
    created.lines.length = 0;
    useDeviceStore.setState({ reducedMotion: true });
    const on = render(view());
    expect(on.container.innerHTML).toBe(markupOff);
    expect(created.lines.map(positions)).toEqual(posOff);
  });

  it("NYC10: no frame hook in the new sources; the viewport mounts the lines inside the rise group after the stars", () => {
    const dir = "src/components/canvas3d/newYear/";
    for (const f of ["NewYearConstellations.tsx", "newYearConstellationLines.ts"]) {
      expect(readFileSync(dir + f, "utf8")).not.toContain("useFrame");
    }
    const viewport = readFileSync(dir + "NewYearSceneViewport.tsx", "utf8");
    const mount = viewport.indexOf("<NewYearConstellations zoneCount={view.zoneCount} zone={view.zone} />");
    expect(mount).toBeGreaterThan(viewport.indexOf("<NewYearStars"));
    expect(mount).toBeLessThan(viewport.indexOf("</NewYearEnvironment>"));
  });
});

