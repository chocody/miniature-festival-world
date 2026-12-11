// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_SCULPTURE } from "@/config/events/newYear.scene.config";
import {
  NEW_YEAR_SKY_CAMERA_ELEVATION_DEG,
  SKY_BASE_Y,
  SKY_CENTER_X,
  SKY_PLANE_Z,
  SKY_ZONE_WIDTH,
} from "@/config/events/newYear.sky.config";
import {
  NEW_YEAR_VILLAGE,
  NEW_YEAR_VILLAGE_PART_SCALE,
  NEW_YEAR_VILLAGE_RING_OFFSETS,
  NEW_YEAR_VILLAGE_RINGS,
  NEW_YEAR_VILLAGE_SKY_GAP,
} from "@/config/events/newYear.village.config";
import { VILLAGE_LIGHTS } from "@/config/look.config";
import { QUALITY_TIERS } from "@/config/performance.config";
import {
  VILLAGE_HOUSE_BODY_PARTS,
  VILLAGE_HOUSE_ROOF_GEOMETRY,
  VILLAGE_HOUSE_ROOF_Y_OFFSET,
  VILLAGE_LAMP_HEAD_PART,
  VILLAGER_PARTS,
} from "@/config/villageParts.config";
import { evenRingPlacements, ringVillagers } from "@/core/world/ringVillage";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { segmentTextWidth } from "@/core/world/segmentDigits";
import {
  NEW_YEAR_PINE_CLUMP_TRANSFORMS,
  NEW_YEAR_VILLAGE_LAYOUT,
  NEW_YEAR_VILLAGE_OBJECT_NAMES,
  newYearVillageParts,
} from "./newYearVillageLayout";

/* MFW-136: footprints are vertical cylinders at (x, z) with radius r and height h, both x the instance scale. */

interface Footprint {
  readonly kind: "house" | "pine" | "lamp" | "villager";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
  readonly h: number;
}

const shell = VILLAGE_HOUSE_BODY_PARTS.FULL.geometry;
const roof = VILLAGE_HOUSE_ROOF_GEOMETRY;
if (shell.kind !== "staticMesh") throw new Error("the house shell is a static mesh");
const head = VILLAGE_LAMP_HEAD_PART.geometry;
const hat = VILLAGER_PARTS.hat.geometry;
const cap = NEW_YEAR_VILLAGE.pineSnowCap;
if (head.kind !== "icosahedron" || hat.kind !== "cone") throw new Error("unexpected part geometry");

const LOCAL = {
  house: {
    r: Math.hypot(Math.max(shell.width, roof.width) / 2, Math.max(shell.depth, roof.depth) / 2),
    h: VILLAGE_HOUSE_ROOF_Y_OFFSET + roof.height / 2,
  },
  pine: { r: Math.max(...NEW_YEAR_VILLAGE.pineClumps.map((c) => c.radius), cap.radius), h: cap.y + cap.radius },
  lamp: { r: head.radius, h: VILLAGE_LAMP_HEAD_PART.yOffset + head.radius },
  villager: { r: hat.radius, h: VILLAGER_PARTS.hat.yOffset + hat.height / 2 },
} as const;

function footprint(kind: Footprint["kind"], t: InstanceTransform): Footprint {
  return { kind, x: t.position.x, y: t.position.y, z: t.position.z, r: LOCAL[kind].r * t.scale, h: LOCAL[kind].h * t.scale };
}

const HIGH_VILLAGERS = ringVillagers(NEW_YEAR_VILLAGE, NEW_YEAR_PLAZA.groundY, NEW_YEAR_VILLAGE.villagers.length).bodies;
const L = NEW_YEAR_VILLAGE_LAYOUT;
const ALL: readonly Footprint[] = [
  ...L.houses.map((t) => footprint("house", t)),
  ...L.pineTrunks.map((t) => footprint("pine", t)),
  ...L.lamps.map((t) => footprint("lamp", t)),
  ...HIGH_VILLAGERS.map((t) => footprint("villager", t)),
];
const dist = (f: { x: number; z: number }) => Math.hypot(f.x, f.z);

const PHI = (NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * Math.PI) / 180;
const S_ZONE = SKY_BASE_Y * Math.cos(PHI) - SKY_PLANE_Z * Math.sin(PHI);
/** The footprint's top-back point on the screen-up axis of the SHELL view is above the newest zone's bottom edge, within its width. */
function coversSky(f: Footprint): boolean {
  const sTop = f.h * Math.cos(PHI) - (f.z - f.r) * Math.sin(PHI);
  return sTop > S_ZONE && Math.abs(f.x - SKY_CENTER_X) - f.r < SKY_ZONE_WIDTH / 2;
}

describe("new year village layout (MFW-136)", () => {
  it("NVL1 houses, pines and lamps lie outside the plaza; villagers on the ring path; on the ground; inside the ground disc", () => {
    expect(ALL.filter((f) => f.kind === "house")).toHaveLength(6);
    expect(ALL.filter((f) => f.kind === "pine")).toHaveLength(5);
    expect(ALL.filter((f) => f.kind === "lamp")).toHaveLength(7); // MFW-165: none behind the sign
    for (const f of ALL.filter((f) => f.kind !== "villager")) {
      expect(dist(f) - f.r, `${f.kind} inner edge`).toBeGreaterThanOrEqual(NEW_YEAR_PLAZA.radius);
    }
    const villagers = ALL.filter((f) => f.kind === "villager");
    expect(villagers).toHaveLength(6);
    for (const f of villagers) {
      expect(dist(f)).toBeGreaterThanOrEqual(NEW_YEAR_PLAZA.radius - NEW_YEAR_PLAZA.ringPath.width);
      expect(dist(f)).toBeLessThanOrEqual(NEW_YEAR_PLAZA.radius);
    }
    for (const f of ALL) {
      expect(f.y).toBe(NEW_YEAR_PLAZA.groundY);
      expect(dist(f) + f.r, `${f.kind} outer edge`).toBeLessThanOrEqual(NEW_YEAR_PLAZA.groundRadius);
    }
  });

  it("NVL2 no two footprints overlap", () => {
    for (let i = 0; i < ALL.length; i++) {
      for (let j = i + 1; j < ALL.length; j++) {
        const a = ALL[i];
        const b = ALL[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < a.r + b.r) expect.fail(`${a.kind}#${i} overlaps ${b.kind}#${j} (gap ${(d - a.r - b.r).toFixed(3)})`);
      }
    }
  });

  it("NVL3 no footprint touches the plinth box", () => {
    const halfW = (segmentTextWidth(NEW_YEAR_SCULPTURE.text, NEW_YEAR_SCULPTURE) + 2 * NEW_YEAR_SCULPTURE.plinth.margin) / 2;
    const halfD = NEW_YEAR_SCULPTURE.plinth.depth / 2;
    for (const f of ALL) {
      const touches = Math.abs(f.x) < halfW + f.r && Math.abs(f.z) < halfD + f.r;
      expect(touches, `${f.kind} at (${f.x.toFixed(2)}, ${f.z.toFixed(2)})`).toBe(false);
    }
  });

  it("NVL4 sky keep-out: no kept footprint covers the newest sky zone; each gap placement does (the gap is minimal)", () => {
    for (const f of ALL) {
      expect(f.z - f.r, `${f.kind} behind the sky plane`).toBeGreaterThan(SKY_PLANE_Z);
      expect(coversSky(f), `${f.kind} at (${f.x.toFixed(2)}, ${f.z.toFixed(2)})`).toBe(false);
    }
    const R = NEW_YEAR_PLAZA.radius;
    const S = NEW_YEAR_VILLAGE_PART_SCALE;
    const place = (kind: "house" | "pine", key: "houses" | "pines") => {
      const ring = NEW_YEAR_VILLAGE_RINGS[key];
      const full = evenRingPlacements(ring.count, ring.startDeg, R + NEW_YEAR_VILLAGE_RING_OFFSETS[key], S);
      return NEW_YEAR_VILLAGE_SKY_GAP[key].map((i) => {
        const p = full[i];
        const a = (p.angleDeg * Math.PI) / 180;
        return footprint(kind, {
          position: { x: p.radius * Math.sin(a), y: NEW_YEAR_PLAZA.groundY, z: p.radius * Math.cos(a) },
          yawRad: 0,
          scale: p.scale,
        });
      });
    };
    const gap = [...place("house", "houses"), ...place("pine", "pines")];
    expect(gap).toHaveLength(5);
    // Every gap placement covers the sky.
    for (const f of gap) expect(coversSky(f), `${f.kind} at (${f.x.toFixed(2)}, ${f.z.toFixed(2)})`).toBe(true);
    // Control: a house at 180 degrees, r 4.0, covers the sky.
    expect(coversSky(footprint("house", { position: { x: 0, y: 0, z: -4 }, yawRad: 0, scale: NEW_YEAR_VILLAGE_PART_SCALE }))).toBe(true);
  });

  it("NVL5 15 pine clumps (3 per pine), the top clump from the cap; the draw list of a tier is one reference", () => {
    expect(NEW_YEAR_PINE_CLUMP_TRANSFORMS).toHaveLength(15);
    expect(NEW_YEAR_PINE_CLUMP_TRANSFORMS).toHaveLength(3 * L.pineTrunks.length);
    expect(Object.isFrozen(NEW_YEAR_PINE_CLUMP_TRANSFORMS)).toBe(true);
    const top = NEW_YEAR_PINE_CLUMP_TRANSFORMS[10]; // the caps follow the 10 lower clumps
    expect(top).toBe(L.pineSnowCaps[0]);
    expect(top.position.y).toBeCloseTo(0.88 * 1.3, 12);
    expect(top.scale).toBeCloseTo(0.15 * 1.3, 12);
    for (const t of QUALITY_TIERS) expect(newYearVillageParts(t)).toBe(newYearVillageParts(t));
  });

  it("NVL6 only windows and lamp heads are emissive, at the NIGHT levels", () => {
    const n = NEW_YEAR_VILLAGE_OBJECT_NAMES;
    for (const t of QUALITY_TIERS) {
      for (const d of newYearVillageParts(t)) {
        const want =
          d.name === n.houseWindows
            ? VILLAGE_LIGHTS[NEW_YEAR_LIGHT_PRESET].windowEmissiveIntensity
            : d.name === n.lampHeads
              ? VILLAGE_LIGHTS[NEW_YEAR_LIGHT_PRESET].lanternEmissiveIntensity
              : undefined;
        expect(d.emissiveIntensity, `${t} ${d.name}`).toBe(want);
      }
    }
  });
});
