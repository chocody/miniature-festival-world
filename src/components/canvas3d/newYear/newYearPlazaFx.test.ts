import { BoxGeometry, Color, InstancedMesh, MeshStandardMaterial } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NEW_YEAR_LAUNCHPADS,
  NEW_YEAR_SCULPTURE_GLOW_INDEX,
  NEW_YEAR_SCULPTURE_GLOW_LOOK as LOOK,
} from "@/config/events/newYear.fx.config";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_SIGN_LIGHT } from "@/config/events/newYear.night.config";
import { NEW_YEAR_VILLAGE } from "@/config/events/newYear.village.config";
import { MIN_TOUCH_TARGET_WORLD_RADIUS, NO_BOUNCE, TAP_PROXY_INRADIUS_RATIO } from "@/config/gimmicks.config";
import { EFFECT_POOL_CAPS } from "@/config/performance.config";
import { createLampGlowFrame, createObjectPoolManager, writeLampGlowFrameAt } from "@/core/effects";
import { ringPlacementTransform } from "@/core/world/ringVillage";
import {
  createNewYearTapProxyAssets,
  createSculptureGlowState,
  createSignLightState,
  NEW_YEAR_CONFETTI_ORIGIN,
  NEW_YEAR_FIREWORK_BASE_Y,
  NEW_YEAR_LAUNCHPAD_POINTS,
  NEW_YEAR_LAUNCHPAD_TAP_TARGETS,
  NEW_YEAR_LAUNCHPAD_TRANSFORMS,
  NEW_YEAR_SCULPTURE_TAP_TARGET,
  recordNewYearFx,
  signBaseIntensity,
  startSculptureFx,
  stepSignLight,
  writeSculptureGlow,
} from "./newYearPlazaFx";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "./newYearSceneNames";

afterEach(() => vi.restoreAllMocks());

const DEG = Math.PI / 180;
const P = NEW_YEAR_LAUNCHPADS;

function sculptureMesh() {
  return new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 1);
}
const materialOf = (m: InstancedMesh) => m.material as MeshStandardMaterial;

describe("New Year plaza fx helpers (MFW-149)", () => {
  it("PFL1 4 pad points at (r·sin a, r·cos a); frozen; the transforms stand on the plaza", () => {
    expect(NEW_YEAR_LAUNCHPAD_POINTS).toHaveLength(4);
    P.anglesDeg.forEach((a, i) => {
      expect(NEW_YEAR_LAUNCHPAD_POINTS[i].x).toBeCloseTo(P.radius * Math.sin(a * DEG), 9);
      expect(NEW_YEAR_LAUNCHPAD_POINTS[i].z).toBeCloseTo(P.radius * Math.cos(a * DEG), 9);
      expect(NEW_YEAR_LAUNCHPAD_TRANSFORMS[i].position.y).toBe(NEW_YEAR_PLAZA.groundY);
    });
    expect(NEW_YEAR_LAUNCHPAD_POINTS[0].x).toBeLessThan(NEW_YEAR_LAUNCHPAD_POINTS[3].x); // index 0 is the leftmost
    for (const o of [NEW_YEAR_LAUNCHPAD_POINTS, NEW_YEAR_LAUNCHPAD_TRANSFORMS, NEW_YEAR_LAUNCHPAD_TAP_TARGETS, ...NEW_YEAR_LAUNCHPAD_POINTS]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
    expect(Object.isFrozen(NEW_YEAR_SCULPTURE_TAP_TARGET)).toBe(true);
    expect(NEW_YEAR_FIREWORK_BASE_Y).toBe(NEW_YEAR_PLAZA.groundY + P.padHeight);
  });

  it("PFL2 every pad sits inside the ring path, outside the sculpture footprint, and clear of every villager and lamp base", () => {
    const innerEdge = NEW_YEAR_PLAZA.radius - NEW_YEAR_PLAZA.ringPath.width;
    const bases = [
      ...NEW_YEAR_VILLAGE.villagers.map((v) => ringPlacementTransform(v, NEW_YEAR_PLAZA.groundY, "AXIS").position),
      ...NEW_YEAR_VILLAGE.lamps.map((l) => ringPlacementTransform(l, NEW_YEAR_PLAZA.groundY, "OUT").position),
    ];
    expect(bases.length).toBeGreaterThan(0);
    for (const p of NEW_YEAR_LAUNCHPAD_POINTS) {
      expect(Math.hypot(p.x, p.z) + P.padRadius).toBeLessThanOrEqual(innerEdge);
      // MFW-165: clear of the 2027 sign at the back of the plaza.
      expect(p.z - P.padRadius).toBeGreaterThan(NEW_YEAR_SCULPTURE_TAP_TARGET.center.z + NEW_YEAR_SCULPTURE_TAP_TARGET.scale[2] / 2);
      for (const b of bases) expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeGreaterThanOrEqual(P.clearance);
    }
  });

  it("PFL3 pad proxies cover the touch target; the 2027 sign box (MFW-165) is 2.67 × 1.08 × 0.48 centred at (0, 0.54, −1.6); confetti from its top", () => {
    expect(NEW_YEAR_LAUNCHPAD_TAP_TARGETS).toHaveLength(4);
    NEW_YEAR_LAUNCHPAD_TAP_TARGETS.forEach((t, i) => {
      expect(t.name).toBe(`${NEW_YEAR_PLAZA_FX_OBJECT_NAMES.launchpadTapPrefix}${i}`);
      for (const s of t.scale) expect(s * TAP_PROXY_INRADIUS_RATIO).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_WORLD_RADIUS - 1e-12);
      expect(t.center.y).toBeCloseTo(NEW_YEAR_PLAZA.groundY + P.padHeight / 2, 12);
    });
    const [w, h, d] = NEW_YEAR_SCULPTURE_TAP_TARGET.scale;
    // the plinth (3.95 + 2 × 0.25 wide, 0.8 deep) and the text (1.4 over a 0.4 plinth), scaled by 0.6
    expect(w).toBeCloseTo(2.67, 9);
    expect(h).toBeCloseTo(1.08, 9);
    expect(d).toBeCloseTo(0.48, 9);
    expect(NEW_YEAR_SCULPTURE_TAP_TARGET.center).toEqual({ x: 0, y: expect.closeTo(0.54, 9), z: -1.6 });
    expect(NEW_YEAR_SCULPTURE_TAP_TARGET.name).toBe(NEW_YEAR_PLAZA_FX_OBJECT_NAMES.sculptureTap);
    expect(NEW_YEAR_CONFETTI_ORIGIN).toEqual({ x: 0, y: expect.closeTo(1.08, 9), z: -1.6 });
  });

  it("PFL4 writeSculptureGlow: no entry = untouched; the curve's intensity; static under reduced motion; off at durationMs", () => {
    const mesh = sculptureMesh();
    const mat = materialOf(mesh);
    const before = { emissive: mat.emissive.getHex(), intensity: mat.emissiveIntensity };
    const pools = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH);
    const state = createSculptureGlowState(LOOK);
    expect(writeSculptureGlow(mesh, pools.glow, 1_000, false, LOOK, state)).toBe(false);
    expect({ emissive: mat.emissive.getHex(), intensity: mat.emissiveIntensity }).toEqual(before);

    const t0 = 10_000;
    const e = pools.glow.acquire(t0);
    e.state.lampIndex = NEW_YEAR_SCULPTURE_GLOW_INDEX;
    const age = LOOK.attackMs + 1;
    expect(writeSculptureGlow(mesh, pools.glow, t0 + age, false, LOOK, state)).toBe(true);
    expect(mat.emissive.getHex()).toBe(new Color(LOOK.color).getHex());
    expect(mat.emissiveIntensity).toBe(writeLampGlowFrameAt(age, false, createLampGlowFrame(), LOOK, NO_BOUNCE).intensity);
    expect(mat.emissiveIntensity).toBeGreaterThan(0);

    for (const a of [0, 1_000, LOOK.durationMs - 1]) {
      expect(writeSculptureGlow(mesh, pools.glow, t0 + a, true, LOOK, state)).toBe(true);
      expect(mat.emissiveIntensity).toBe(LOOK.peakIntensity);
    }

    expect(writeSculptureGlow(mesh, pools.glow, t0 + LOOK.durationMs, false, LOOK, state)).toBe(false);
    expect(e.active).toBe(false);
    expect(mat.emissiveIntensity).toBe(0);

    const again = pools.glow.acquire(t0);
    again.state.lampIndex = NEW_YEAR_SCULPTURE_GLOW_INDEX;
    expect(() => writeSculptureGlow(null, pools.glow, t0 + 10, false, LOOK, state)).not.toThrow();
    expect(writeSculptureGlow(null, pools.glow, t0 + 20, false, LOOK, state)).toBe(true);
  });

  it("PFL7 (MFW-172) the sign's light: lit at once when first seen lit, else fades in and out; reduced motion switches at once", () => {
    const { fadeMs, dimIntensity, litIntensity } = NEW_YEAR_SIGN_LIGHT;
    const open = createSignLightState();
    expect(stepSignLight(open, true, 5_000, false)).toBe(false);
    expect(open.level).toBe(1);

    const s = createSignLightState();
    expect(stepSignLight(s, false, 0, false)).toBe(false);
    expect(s.level).toBe(0);
    expect(stepSignLight(s, true, 1_000, false)).toBe(true);
    expect(s.level).toBe(0);
    expect(stepSignLight(s, true, 1_000 + fadeMs / 2, false)).toBe(true);
    expect(s.level).toBeCloseTo(0.5, 12);
    // Turned back half way: it fades from where it is.
    expect(stepSignLight(s, false, 1_000 + fadeMs / 2, false)).toBe(true);
    expect(s.level).toBeCloseTo(0.5, 12);
    expect(stepSignLight(s, false, 1_000 + 2 * fadeMs, false)).toBe(false);
    expect(s.level).toBe(0);
    expect(stepSignLight(s, true, 9_000, true)).toBe(false);
    expect(s.level).toBe(1);
    expect(stepSignLight(s, true, 9_001, false)).toBe(false); // settled: motion coming back does not replay the fade

    expect(signBaseIntensity(0)).toBe(dimIntensity);
    expect(signBaseIntensity(1)).toBeCloseTo(litIntensity, 12);
  });

  it("PFL8 (MFW-172) the tap glow is added on top of the lit sign and leaves it lit", () => {
    const mesh = sculptureMesh();
    const mat = materialOf(mesh);
    const pools = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH);
    const state = createSculptureGlowState(LOOK);
    const base = signBaseIntensity(1);
    expect(writeSculptureGlow(mesh, pools.glow, 1_000, false, LOOK, state, base)).toBe(false);
    expect(mat.emissive.getHex()).toBe(new Color(LOOK.color).getHex());
    expect(mat.emissiveIntensity).toBe(base);
    const e = pools.glow.acquire(2_000);
    e.state.lampIndex = NEW_YEAR_SCULPTURE_GLOW_INDEX;
    expect(writeSculptureGlow(mesh, pools.glow, 2_100, true, LOOK, state, base)).toBe(true);
    expect(mat.emissiveIntensity).toBeCloseTo(base + LOOK.peakIntensity, 12);
    expect(writeSculptureGlow(mesh, pools.glow, 2_000 + LOOK.durationMs, false, LOOK, state, base)).toBe(false);
    expect(mat.emissiveIntensity).toBe(base);
  });

  it("PFL5 startSculptureFx: one glow + one confetti; a re-tap keeps the glow entry (never dips) and adds confetti; LOW caps hold", () => {
    const pools = createObjectPoolManager(EFFECT_POOL_CAPS.HIGH);
    const t0 = 50_000;
    startSculptureFx(pools, t0, LOOK.attackMs, NEW_YEAR_CONFETTI_ORIGIN, 0);
    expect(pools.glow.activeCount).toBe(1);
    expect(pools.confetti.activeCount).toBe(1);
    let glow = null as null | ReturnType<typeof pools.glow.entryAt>;
    for (let s = 0; s < pools.glow.capacity; s++) if (pools.glow.entryAt(s).active) glow = pools.glow.entryAt(s);
    expect(glow!.state.lampIndex).toBe(NEW_YEAR_SCULPTURE_GLOW_INDEX);
    const c = pools.confetti.entryAt(0);
    expect(c.state).toEqual({ x: NEW_YEAR_CONFETTI_ORIGIN.x, y: NEW_YEAR_CONFETTI_ORIGIN.y, z: NEW_YEAR_CONFETTI_ORIGIN.z, paletteIndex: 0 });

    const t1 = t0 + 1_000;
    startSculptureFx(pools, t1, LOOK.attackMs, NEW_YEAR_CONFETTI_ORIGIN, 1);
    expect(pools.glow.activeCount).toBe(1);
    let still = null as null | ReturnType<typeof pools.glow.entryAt>;
    for (let s = 0; s < pools.glow.capacity; s++) if (pools.glow.entryAt(s).active) still = pools.glow.entryAt(s);
    expect(still).toBe(glow);
    expect(still!.startedAtMs).toBe(t1 - Math.min(t1 - t0, LOOK.attackMs));
    expect(pools.confetti.activeCount).toBe(2);

    const low = createObjectPoolManager(EFFECT_POOL_CAPS.LOW);
    for (let i = 0; i < 5; i++) startSculptureFx(low, t0 + 10 * i, LOOK.attackMs, NEW_YEAR_CONFETTI_ORIGIN, i);
    expect(low.activeCount("confetti")).toBe(1);
    expect(low.activeCount("glow")).toBe(1);
  });

  it("PFL6 recordNewYearFx counts 1, 2, …; a null element does nothing", () => {
    const el = document.createElement("section");
    recordNewYearFx(el, "firework");
    expect(el.getAttribute("data-new-year-fx")).toBe("firework");
    expect(el.getAttribute("data-new-year-fx-count")).toBe("1");
    recordNewYearFx(el, "sculpture");
    expect(el.getAttribute("data-new-year-fx")).toBe("sculpture");
    expect(el.getAttribute("data-new-year-fx-count")).toBe("2");
    expect(() => recordNewYearFx(null, "firework")).not.toThrow();
  });

  it("the proxy assets dispose their two geometries and the material", () => {
    const a = createNewYearTapProxyAssets();
    const spies = [a.sphere, a.box, a.material].map((o) => vi.spyOn(o, "dispose"));
    a.dispose();
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
  });
});
