import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUALITY_TIER,
  EFFECT_KINDS,
  EFFECT_POOL_CAPS,
  CHIMNEY_SMOKE_PUFFS_PER_TAP,
  FALLING_LEAF_SLOTS,
  FALLING_LEAVES_PER_TAP,
  FIREWORK_SPARKS_PER_BURST,
  SPARKLE_PARTICLES_PER_BURST,
  CHRISTMAS_SNOW_TIERS,
  CONFETTI_PIECES_PER_BURST,
  NEW_YEAR_PLAZA_FX_RENDER_BUDGETS,
  NEW_YEAR_STAR_RENDER_BUDGETS,
  NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS,
  NEW_YEAR_ENVIRONMENT_TIERS,
  NEW_YEAR_VILLAGE_RENDER_BUDGETS,
  NEW_YEAR_VILLAGE_TIERS,
  ENVIRONMENT_RENDER_BUDGETS,
  KRATHONG_RIPPLE_MAX_TRIANGLES,
  LIVING_WORLD_RENDER_BUDGETS,
  LIVING_WORLD_TIERS,
  DROP_TO_LOW_FPS_THRESHOLD,
  FLOOR_QUALITY_TIER,
  QUALITY_TIERS,
  FOLIAGE_TIERS,
  FPS_SAMPLE_WINDOW_MS,
  FPS_STALL_GAP_MS,
  FPS_SUSTAIN_MS,
  FPS_WARMUP_MS,
  HIGH_TIER_MIN_DEVICE_MEMORY_GB,
  HIGH_TIER_MIN_HARDWARE_CONCURRENCY,
  LOW_TIER_MAX_DEVICE_MEMORY_GB,
  LOW_TIER_MAX_HARDWARE_CONCURRENCY,
  STEP_DOWN_FPS_THRESHOLD,
  TIER_ANTIALIAS,
  TIER_BUDGETS,
  TIER_SETTLE_MS,
  WATER_EFFECT_TIERS,
} from "./performance.config";
import { ZONE_ITEM_CAP } from "./world.config";
import { LOY_KRATHONG_VILLAGERS } from "./events/loyKrathong.life.config";
import { STAR_DESIGN_IDS } from "./starDesigns.config";

describe("performance.config (owner numbers, open question #5)", () => {
  it("T1: the tiers are HIGH, MEDIUM, LOW and the floor is LOW", () => {
    expect(QUALITY_TIERS).toEqual(["HIGH", "MEDIUM", "LOW"]);
    expect(FLOOR_QUALITY_TIER).toBe("LOW");
  });
  it("has the owner thresholds (T2)", () => {
    expect(DROP_TO_LOW_FPS_THRESHOLD).toBe(20);
    expect(STEP_DOWN_FPS_THRESHOLD).toEqual({ HIGH: 45, MEDIUM: 30, LOW: null });
    expect(FPS_SUSTAIN_MS).toBe(5000);
    expect(FPS_WARMUP_MS).toBe(2000);
    expect(HIGH_TIER_MIN_DEVICE_MEMORY_GB).toBe(8);
    expect(HIGH_TIER_MIN_HARDWARE_CONCURRENCY).toBe(8);
    expect(LOW_TIER_MAX_DEVICE_MEMORY_GB).toBe(3);
    expect(LOW_TIER_MAX_HARDWARE_CONCURRENCY).toBe(4);
  });
  it("has the owner budgets, frozen", () => {
    expect(TIER_BUDGETS).toEqual({
      HIGH: { pixelRatioCap: 2, shadows: true, maxTextureSize: 2048, riverItemCap: 80, riverItemCastShadow: true },
      MEDIUM: { pixelRatioCap: 1.5, shadows: false, maxTextureSize: 1024, riverItemCap: 48, riverItemCastShadow: false },
      LOW: { pixelRatioCap: 1, shadows: false, maxTextureSize: 512, riverItemCap: 24, riverItemCastShadow: false },
    });
    expect(Object.isFrozen(TIER_BUDGETS)).toBe(true);
    expect(Object.isFrozen(TIER_BUDGETS.HIGH)).toBe(true);
    expect(Object.isFrozen(STEP_DOWN_FPS_THRESHOLD)).toBe(true);
  });
  it("river budget (lead PLACEHOLDER, MFW-25)", () => {
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
      const cap = TIER_BUDGETS[tier].riverItemCap;
      expect(Number.isSafeInteger(cap)).toBe(true);
      expect(cap).toBeGreaterThanOrEqual(1);
      expect(cap).toBeLessThanOrEqual(ZONE_ITEM_CAP);
    }
    expect(TIER_BUDGETS.HIGH.riverItemCap).toBeGreaterThanOrEqual(TIER_BUDGETS.MEDIUM.riverItemCap);
    expect(TIER_BUDGETS.MEDIUM.riverItemCap).toBeGreaterThanOrEqual(TIER_BUDGETS.LOW.riverItemCap);
    expect(TIER_BUDGETS.LOW.riverItemCap).toBeLessThan(ZONE_ITEM_CAP);
    expect(TIER_BUDGETS.MEDIUM.riverItemCastShadow).toBe(false);
    expect(TIER_BUDGETS.LOW.riverItemCastShadow).toBe(false);
  });
  it("orders the thresholds", () => {
    expect(DROP_TO_LOW_FPS_THRESHOLD).toBeLessThan(STEP_DOWN_FPS_THRESHOLD.MEDIUM!);
    expect(STEP_DOWN_FPS_THRESHOLD.MEDIUM!).toBeLessThan(STEP_DOWN_FPS_THRESHOLD.HIGH!);
  });
  it("keeps the SSR default and positive technical numbers", () => {
    expect(DEFAULT_QUALITY_TIER).toBe("MEDIUM");
    expect(FPS_SAMPLE_WINDOW_MS).toBeGreaterThan(0);
    expect(TIER_SETTLE_MS).toBeGreaterThan(0);
    expect(FPS_STALL_GAP_MS).toBeGreaterThan(0);
  });
  it("antialias per tier (lead decision, MFW-27)", () => {
    expect(TIER_ANTIALIAS).toEqual({ HIGH: true, MEDIUM: true, LOW: false });
    expect(Object.isFrozen(TIER_ANTIALIAS)).toBe(true);
  });
  it("effect pool caps per tier (lead decision, MFW-28)", () => {
    expect(Object.isFrozen(EFFECT_POOL_CAPS)).toBe(true);
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
      const caps = EFFECT_POOL_CAPS[tier];
      expect(Object.isFrozen(caps)).toBe(true);
      expect(Object.keys(caps).sort()).toEqual([...EFFECT_KINDS].sort());
      for (const kind of EFFECT_KINDS) expect(Number.isInteger(caps[kind]) && caps[kind] > 0).toBe(true);
    }
    for (const kind of EFFECT_KINDS) {
      expect(EFFECT_POOL_CAPS.HIGH[kind]).toBeGreaterThanOrEqual(EFFECT_POOL_CAPS.MEDIUM[kind]);
      expect(EFFECT_POOL_CAPS.MEDIUM[kind]).toBeGreaterThanOrEqual(EFFECT_POOL_CAPS.LOW[kind]);
    }
  });
  it("PC1: the MFW-60 kinds are covered by the per-kind caps (DRAFT)", () => {
    for (const kind of ["nudge", "windowGlow", "firework", "skyLantern"] as const) {
      expect(EFFECT_KINDS).toContain(kind);
      expect(EFFECT_POOL_CAPS.LOW[kind]).toBeGreaterThan(0);
    }
  });
  it("PC84: smoke puffs per tap are HIGH ≥ MEDIUM ≥ LOW ≥ 1 and fewer than MFW-72's HIGH 6 (owner: \"ไม่เยอะมาก\", MFW-84 DRAFT)", () => {
    const MFW72_SMOKE_PUFFS_HIGH = 6; // the MFW-72 value, named for this check
    const t = CHIMNEY_SMOKE_PUFFS_PER_TAP;
    expect(t.HIGH).toBeGreaterThanOrEqual(t.MEDIUM);
    expect(t.MEDIUM).toBeGreaterThanOrEqual(t.LOW);
    expect(t.LOW).toBeGreaterThanOrEqual(1);
    expect(t.HIGH).toBeLessThan(MFW72_SMOKE_PUFFS_HIGH);
  });
  it("PC2: FIREWORK_SPARKS_PER_BURST is a positive integer, HIGH ≥ MEDIUM ≥ LOW, frozen (MFW-60 DRAFT)", () => {
    expect(Object.isFrozen(FIREWORK_SPARKS_PER_BURST)).toBe(true);
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
      expect(Number.isInteger(FIREWORK_SPARKS_PER_BURST[tier]) && FIREWORK_SPARKS_PER_BURST[tier] > 0).toBe(true);
    }
    expect(FIREWORK_SPARKS_PER_BURST.HIGH).toBeGreaterThanOrEqual(FIREWORK_SPARKS_PER_BURST.MEDIUM);
    expect(FIREWORK_SPARKS_PER_BURST.MEDIUM).toBeGreaterThanOrEqual(FIREWORK_SPARKS_PER_BURST.LOW);
  });
  it("PC3: smoke puffs / falling leaves per tap are positive integers, HIGH ≥ MEDIUM ≥ LOW, frozen; slots = the max (MFW-72 DRAFT)", () => {
    for (const table of [CHIMNEY_SMOKE_PUFFS_PER_TAP, FALLING_LEAVES_PER_TAP]) {
      expect(Object.isFrozen(table)).toBe(true);
      expect(Object.keys(table).sort()).toEqual(["HIGH", "LOW", "MEDIUM"]);
      for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) expect(Number.isInteger(table[tier]) && table[tier] > 0).toBe(true);
      expect(table.HIGH).toBeGreaterThanOrEqual(table.MEDIUM);
      expect(table.MEDIUM).toBeGreaterThanOrEqual(table.LOW);
    }
    expect(FALLING_LEAF_SLOTS).toBe(Math.max(FALLING_LEAVES_PER_TAP.HIGH, FALLING_LEAVES_PER_TAP.MEDIUM, FALLING_LEAVES_PER_TAP.LOW));
    for (const kind of ["chimneySmoke", "fallingLeaves"] as const) {
      expect(EFFECT_KINDS).toContain(kind);
      expect(EFFECT_POOL_CAPS.LOW[kind]).toBeGreaterThan(0);
    }
  });
});

describe("arrival sparkle (MFW-108 DRAFT)", () => {
  it("PC108: EFFECT_KINDS has sparkle; SPARKLE_PARTICLES_PER_BURST frozen positive integers, HIGH ≥ MEDIUM ≥ LOW; LOW cap > 0", () => {
    expect(EFFECT_KINDS).toContain("sparkle");
    expect(Object.isFrozen(SPARKLE_PARTICLES_PER_BURST)).toBe(true);
    expect(Object.keys(SPARKLE_PARTICLES_PER_BURST).sort()).toEqual(["HIGH", "LOW", "MEDIUM"]);
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) {
      const n = SPARKLE_PARTICLES_PER_BURST[tier];
      expect(Number.isInteger(n) && n > 0).toBe(true);
    }
    expect(SPARKLE_PARTICLES_PER_BURST.HIGH).toBeGreaterThanOrEqual(SPARKLE_PARTICLES_PER_BURST.MEDIUM);
    expect(SPARKLE_PARTICLES_PER_BURST.MEDIUM).toBeGreaterThanOrEqual(SPARKLE_PARTICLES_PER_BURST.LOW);
    expect(EFFECT_POOL_CAPS.LOW.sparkle).toBeGreaterThan(0);
  });
});

describe("water effects and environment budgets (lead decision, MFW-49)", () => {
  const ORDER = ["HIGH", "MEDIUM", "LOW"] as const;
  it("LOW is the cheap water variant: no glints, no ripples, static swells (MFW-79)", () => {
    expect(WATER_EFFECT_TIERS.LOW).toEqual({ glintCount: 0, krathongRipples: false, waveMotion: false });
    expect(WATER_EFFECT_TIERS.HIGH.krathongRipples).toBe(true);
    expect(WATER_EFFECT_TIERS.MEDIUM.krathongRipples).toBe(true);
    expect(WATER_EFFECT_TIERS.HIGH.waveMotion).toBe(true);
    expect(WATER_EFFECT_TIERS.MEDIUM.waveMotion).toBe(true);
  });
  it("counts and budgets never grow from HIGH to LOW", () => {
    for (let i = 1; i < ORDER.length; i++) {
      const [hi, lo] = [ORDER[i - 1], ORDER[i]];
      expect(WATER_EFFECT_TIERS[hi].glintCount).toBeGreaterThanOrEqual(WATER_EFFECT_TIERS[lo].glintCount);
      expect(ENVIRONMENT_RENDER_BUDGETS[hi].maxDrawCalls).toBeGreaterThanOrEqual(ENVIRONMENT_RENDER_BUDGETS[lo].maxDrawCalls);
      expect(ENVIRONMENT_RENDER_BUDGETS[hi].maxTriangles).toBeGreaterThanOrEqual(ENVIRONMENT_RENDER_BUDGETS[lo].maxTriangles);
    }
  });
  it("is frozen and positive", () => {
    for (const tier of ORDER) {
      expect(Object.isFrozen(WATER_EFFECT_TIERS[tier])).toBe(true);
      expect(Object.isFrozen(ENVIRONMENT_RENDER_BUDGETS[tier])).toBe(true);
      expect(Number.isInteger(WATER_EFFECT_TIERS[tier].glintCount)).toBe(true);
      expect(ENVIRONMENT_RENDER_BUDGETS[tier].maxDrawCalls).toBeGreaterThan(0);
      expect(ENVIRONMENT_RENDER_BUDGETS[tier].maxTriangles).toBeGreaterThan(0);
    }
    expect(Object.isFrozen(WATER_EFFECT_TIERS)).toBe(true);
    expect(Object.isFrozen(ENVIRONMENT_RENDER_BUDGETS)).toBe(true);
    expect(KRATHONG_RIPPLE_MAX_TRIANGLES).toBeGreaterThan(0);
  });
});

describe("foliage per tier (lead decision, MFW-70)", () => {
  it("FOLIAGE_TIERS: HIGH and MEDIUM draw FULL and sway; LOW draws LIGHT and is static; frozen", () => {
    expect(FOLIAGE_TIERS.HIGH).toEqual({ variant: "FULL", sway: true });
    expect(FOLIAGE_TIERS.MEDIUM).toEqual({ variant: "FULL", sway: true });
    expect(FOLIAGE_TIERS.LOW).toEqual({ variant: "LIGHT", sway: false });
    expect(Object.isFrozen(FOLIAGE_TIERS)).toBe(true);
    for (const tier of ["HIGH", "MEDIUM", "LOW"] as const) expect(Object.isFrozen(FOLIAGE_TIERS[tier])).toBe(true);
  });
});

describe("living world per tier (lead decision, MFW-50)", () => {
  const ORDER = ["HIGH", "MEDIUM", "LOW"] as const;
  it("P1 counts never grow from HIGH to LOW", () => {
    for (let i = 1; i < ORDER.length; i++) {
      const [hi, lo] = [LIVING_WORLD_TIERS[ORDER[i - 1]], LIVING_WORLD_TIERS[ORDER[i]]];
      expect(hi.villagerCount).toBeGreaterThanOrEqual(lo.villagerCount);
      expect(hi.moteCount).toBeGreaterThanOrEqual(lo.moteCount);
    }
  });
  it("P2 LOW: fewest villagers, standing still, no ambient motion, no idle redraw", () => {
    expect(LIVING_WORLD_TIERS.LOW).toMatchObject({
      villagersWalk: false,
      moteCount: 0,
      lanternFlicker: false,
      idleRedrawIntervalMs: null,
    });
    expect(LIVING_WORLD_TIERS.LOW.villagerCount).toBeLessThan(LIVING_WORLD_TIERS.MEDIUM.villagerCount);
    expect(LIVING_WORLD_TIERS.MEDIUM.villagerCount).toBeLessThan(LIVING_WORLD_TIERS.HIGH.villagerCount);
  });
  it("P3 counts fit the villager list; a tier that moves has an integer redraw interval", () => {
    for (const tier of ORDER) {
      const t = LIVING_WORLD_TIERS[tier];
      expect(Number.isInteger(t.villagerCount) && t.villagerCount >= 0).toBe(true);
      expect(Number.isInteger(t.moteCount) && t.moteCount >= 0).toBe(true);
      expect(t.villagerCount).toBeLessThanOrEqual(LOY_KRATHONG_VILLAGERS.length);
      if (t.idleRedrawIntervalMs !== null) expect(Number.isInteger(t.idleRedrawIntervalMs) && t.idleRedrawIntervalMs > 0).toBe(true);
      const moves = t.villagersWalk || t.moteCount > 0 || t.lanternFlicker;
      if (moves) expect(t.idleRedrawIntervalMs).not.toBeNull();
    }
  });
  it("P4 frozen, budgets positive", () => {
    expect(Object.isFrozen(LIVING_WORLD_TIERS)).toBe(true);
    expect(Object.isFrozen(LIVING_WORLD_RENDER_BUDGETS)).toBe(true);
    for (const tier of ORDER) {
      expect(Object.isFrozen(LIVING_WORLD_TIERS[tier])).toBe(true);
      expect(Object.isFrozen(LIVING_WORLD_RENDER_BUDGETS[tier])).toBe(true);
      expect(LIVING_WORLD_RENDER_BUDGETS[tier].maxDrawCalls).toBeGreaterThan(0);
      expect(LIVING_WORLD_RENDER_BUDGETS[tier].maxTriangles).toBeGreaterThan(0);
    }
  });
});

describe("christmas snow tiers (MFW-123)", () => {
  it("PC-SNOW none on LOW, counts positive and descending, intervals from the living world", () => {
    expect(CHRISTMAS_SNOW_TIERS.LOW).toEqual({ flakeCount: 0, idleRedrawIntervalMs: null });
    expect(CHRISTMAS_SNOW_TIERS.HIGH.flakeCount).toBeGreaterThanOrEqual(CHRISTMAS_SNOW_TIERS.MEDIUM.flakeCount);
    expect(CHRISTMAS_SNOW_TIERS.MEDIUM.flakeCount).toBeGreaterThan(0);
    for (const tier of QUALITY_TIERS) expect(Number.isInteger(CHRISTMAS_SNOW_TIERS[tier].flakeCount)).toBe(true);
    for (const tier of ["HIGH", "MEDIUM"] as const) {
      expect(CHRISTMAS_SNOW_TIERS[tier].idleRedrawIntervalMs).toBe(LIVING_WORLD_TIERS[tier].idleRedrawIntervalMs);
    }
    expect(Object.isFrozen(CHRISTMAS_SNOW_TIERS)).toBe(true);
    for (const tier of QUALITY_TIERS) expect(Object.isFrozen(CHRISTMAS_SNOW_TIERS[tier])).toBe(true);
  });
});

describe("new year environment (MFW-135)", () => {
  it("PNY1 frozen; star counts are integers with 0 < LOW <= MEDIUM <= HIGH; segments >= 1; maxDrawCalls equal on every tier", () => {
    expect(Object.isFrozen(NEW_YEAR_ENVIRONMENT_TIERS)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS)).toBe(true);
    for (const tier of QUALITY_TIERS) {
      expect(Object.isFrozen(NEW_YEAR_ENVIRONMENT_TIERS[tier])).toBe(true);
      expect(Object.isFrozen(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS[tier])).toBe(true);
      expect(Number.isInteger(NEW_YEAR_ENVIRONMENT_TIERS[tier].backgroundStarsPerZone)).toBe(true);
      expect(Number.isInteger(NEW_YEAR_ENVIRONMENT_TIERS[tier].roundedSegments)).toBe(true);
      expect(NEW_YEAR_ENVIRONMENT_TIERS[tier].roundedSegments).toBeGreaterThanOrEqual(1);
      for (const n of Object.values(NEW_YEAR_ENVIRONMENT_TIERS[tier])) expect(Number.isInteger(n) && n >= 1).toBe(true);
      expect(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS[tier].maxDrawCalls).toBe(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS.LOW.maxDrawCalls);
    }
    const stars = (tier: (typeof QUALITY_TIERS)[number]) => NEW_YEAR_ENVIRONMENT_TIERS[tier].backgroundStarsPerZone;
    expect(stars("LOW")).toBeGreaterThan(0);
    expect(stars("LOW")).toBeLessThanOrEqual(stars("MEDIUM"));
    expect(stars("MEDIUM")).toBeLessThanOrEqual(stars("HIGH"));
    // MFW-172: every night-scene detail is at most as fine on the lower tier; LOW is cheaper than HIGH in each.
    for (const key of ["groundSegments", "skyColumns", "hillColumns", "poolSegments", "poolRings"] as const) {
      const [high, medium, low] = QUALITY_TIERS.map((t) => NEW_YEAR_ENVIRONMENT_TIERS[t][key]);
      expect(low, key).toBeLessThanOrEqual(medium);
      expect(medium, key).toBeLessThanOrEqual(high);
      expect(low, key).toBeLessThan(high);
    }
  });
});

describe("new year village (MFW-136)", () => {
  it("PNY2 tiers and budgets equal the spec table; deep-frozen; villager counts are integers with LOW <= MEDIUM <= HIGH", () => {
    expect(NEW_YEAR_VILLAGE_TIERS).toEqual({ HIGH: { villagerCount: 6 }, MEDIUM: { villagerCount: 4 }, LOW: { villagerCount: 0 } });
    expect(NEW_YEAR_VILLAGE_RENDER_BUDGETS).toEqual({
      HIGH: { maxDrawCalls: 10, maxTriangles: 7_400 },
      MEDIUM: { maxDrawCalls: 10, maxTriangles: 7_300 },
      LOW: { maxDrawCalls: 7, maxTriangles: 4_200 },
    });
    expect(Object.isFrozen(NEW_YEAR_VILLAGE_TIERS)).toBe(true);
    expect(Object.isFrozen(NEW_YEAR_VILLAGE_RENDER_BUDGETS)).toBe(true);
    for (const tier of QUALITY_TIERS) {
      expect(Object.isFrozen(NEW_YEAR_VILLAGE_TIERS[tier])).toBe(true);
      expect(Object.isFrozen(NEW_YEAR_VILLAGE_RENDER_BUDGETS[tier])).toBe(true);
      expect(Number.isInteger(NEW_YEAR_VILLAGE_TIERS[tier].villagerCount)).toBe(true);
    }
    expect(NEW_YEAR_VILLAGE_TIERS.LOW.villagerCount).toBeLessThanOrEqual(NEW_YEAR_VILLAGE_TIERS.MEDIUM.villagerCount);
    expect(NEW_YEAR_VILLAGE_TIERS.MEDIUM.villagerCount).toBeLessThanOrEqual(NEW_YEAR_VILLAGE_TIERS.HIGH.villagerCount);
  });
});

describe("new year plaza effects (MFW-149)", () => {
  it("PC149 confetti caps 2/2/1, pieces 48/32/16 (DRAFT); plaza fx budgets frozen per tier (lead guard)", () => {
    expect(EFFECT_KINDS).toContain("confetti");
    expect([EFFECT_POOL_CAPS.HIGH.confetti, EFFECT_POOL_CAPS.MEDIUM.confetti, EFFECT_POOL_CAPS.LOW.confetti]).toEqual([2, 2, 1]);
    expect(Object.isFrozen(CONFETTI_PIECES_PER_BURST)).toBe(true);
    expect(Object.keys(CONFETTI_PIECES_PER_BURST).sort()).toEqual(["HIGH", "LOW", "MEDIUM"]);
    for (const tier of QUALITY_TIERS) {
      const n = CONFETTI_PIECES_PER_BURST[tier];
      expect(Number.isInteger(n) && n > 0).toBe(true);
    }
    expect(CONFETTI_PIECES_PER_BURST.HIGH).toBeGreaterThanOrEqual(CONFETTI_PIECES_PER_BURST.MEDIUM);
    expect(CONFETTI_PIECES_PER_BURST.MEDIUM).toBeGreaterThanOrEqual(CONFETTI_PIECES_PER_BURST.LOW);
    expect(CONFETTI_PIECES_PER_BURST).toEqual({ HIGH: 48, MEDIUM: 32, LOW: 16 });
    // MFW-164: HIGH 5_200 → 5_800 and MEDIUM 2_900 → 3_100 for the rising stars added to each New Year firework.
    expect(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS).toEqual({
      HIGH: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 5_800 },
      MEDIUM: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 3_100 },
      LOW: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 800 },
    });
    expect(Object.isFrozen(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS)).toBe(true);
    for (const tier of QUALITY_TIERS) expect(Object.isFrozen(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS[tier])).toBe(true);
  });
});

describe("new year wish stars (MFW-138)", () => {
  it("PC-NYSTAR star budgets equal the lead literals, frozen; one draw call per star design", () => {
    expect(NEW_YEAR_STAR_RENDER_BUDGETS).toEqual({
      HIGH: { maxDrawCalls: 3, maxTriangles: 160_000 },
      MEDIUM: { maxDrawCalls: 3, maxTriangles: 160_000 },
      LOW: { maxDrawCalls: 3, maxTriangles: 8_000 },
    });
    expect(Object.isFrozen(NEW_YEAR_STAR_RENDER_BUDGETS)).toBe(true);
    for (const tier of QUALITY_TIERS) {
      expect(Object.isFrozen(NEW_YEAR_STAR_RENDER_BUDGETS[tier])).toBe(true);
      expect(NEW_YEAR_STAR_RENDER_BUDGETS[tier].maxDrawCalls).toBe(STAR_DESIGN_IDS.length);
    }
  });
});
