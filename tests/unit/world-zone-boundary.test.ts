// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const SPECIFIER = /\b(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
function specifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map((m) => m[1] ?? m[2]);
}

const ALLOWED: Record<string, readonly string[]> = {
  "src/services/api/apiPaths.ts": [],
  "src/services/api/zoneClient.ts": ["@/config/events/types", "@/config/world.config", "./apiPaths", "./creationTypes"],
  "src/services/api/zonePagination.ts": [
    "@/config/events/types",
    "@/config/world.config",
    "@/core/world/zoneManager",
    "@/core/world/riverStretches", // MFW-58: the zone ↔ stretch mapping (three-free)
    "@/store/useWorldStore",
    "./creationTypes", // MFW-58: type-only (the streamed zone map)
    "./zoneClient",
    "@/config/events/eventWorld.config", // MFW-100: per-event zone topology (type-only imports itself, see below)
  ],
  // MFW-100: the per-event world table imports types only.
  "src/config/events/eventWorld.config.ts": ["./types", "@/core/world/riverStretches", "../gimmicks.config"], // MFW-164: FireworkStyle (type only)
  // MFW-58: three-free zone ↔ stretch mapping; its frame import is type-only.
  "src/core/world/riverStretches.ts": ["@/config/world.config", "@/core/coordinates/endlessRiverFrame"],
  "src/core/world/zoneManager.ts": ["@/config/world.config"],
  "src/core/world/growingWorldScaler.ts": ["@/config/world.config"],
  "src/store/useWorldStore.ts": ["zustand", "@/config/events/types", "@/core/world/riverStretches", "@/services/api/creationTypes"],
  "src/components/ui/ZoneNavigator.tsx": [
    "react",
    "@/core/world/growingWorldScaler",
    "@/services/api/zonePagination",
    "@/store/useWorldStore",
    "./EventCopyContext", // MFW-91: per-event copy (strings only)
    "./uiClasses", // MFW-55: class-string constants only (no imports)
    "@/config/events/eventWorld.config", // MFW-110: topology picks the vertical variant
    "./VerticalZoneNavigator",
  ],
  // MFW-110: vertical navigator + band gauge
  "src/components/ui/VerticalZoneNavigator.tsx": [
    "react",
    "@/core/world/riverStretches",
    "@/config/world.config",
    "@/services/api/zonePagination",
    "@/store/useWorldStore",
    "./EventCopyContext",
    "./BandGauge",
    "./uiClasses",
    "@/core/camera/treeTravel", // MFW-174: where the tree scene and the rail meet (three-free)
    "./TreeRail",
  ],
  // MFW-174: the Christmas navigator's rail
  "src/components/ui/TreeRail.tsx": [
    "react",
    "@/config/events/christmas.copy",
    "@/config/look.config",
    "@/core/camera/treeRig",
    "@/core/camera/treeTravel",
    "@/services/auth/myCreationsVault",
    "@/store/useWorldStore",
    "./bandGaugeModel",
    "./treeRailModel",
    "./useOwnedBands",
  ],
  "src/components/ui/treeRailModel.ts": ["@/config/world.config", "@/core/camera/treeRig", "@/core/camera/treeTravel"],
  "src/core/camera/treeTravel.ts": ["./treeRig"],
  "src/components/ui/BandGauge.tsx": [
    "react",
    "@/store/useWorldStore",
    "@/services/auth/myCreationsVault",
    "./EventCopyContext",
    "./bandGaugeModel",
    "./useOwnedBands",
  ],
  "src/components/ui/useOwnedBands.ts": ["react", "@/services/auth/myCreationsVault", "@/store/useWorldStore"],
  "src/components/ui/bandGaugeModel.ts": ["@/config/world.config", "@/core/world/riverStretches"],
};

const NAV_FILES = [
  "src/components/ui/VerticalZoneNavigator.tsx",
  "src/components/ui/BandGauge.tsx",
  "src/components/ui/TreeRail.tsx",
  "src/components/ui/treeRailModel.ts",
  "src/core/camera/treeTravel.ts",
  "src/components/ui/useOwnedBands.ts",
  "src/components/ui/bandGaugeModel.ts",
];
const listDir = (dir: string, re: RegExp) =>
  readdirSync(join(ROOT, dir)).filter((f) => re.test(f) && !/\.test\./.test(f)).map((f) => `${dir}/${f}`);
const ZONE_FILES = [
  ...listDir("src/core/world", /^zone.*\.ts$/),
  "src/core/world/riverVisibility.ts",
  "src/core/world/growingWorldScaler.ts",
  ...listDir("src/services/api", /^zone.*\.ts$/),
  "src/components/ui/ZoneNavigator.tsx",
];

describe("world / zone import boundary", () => {
  it("landing-path files import only from the allowlist", () => {
    for (const [file, allowed] of Object.entries(ALLOWED)) {
      const found = [...new Set(specifiers(read(file)))];
      const extra = found.filter((f) => !allowed.includes(f));
      expect({ file, extra }).toEqual({ file, extra: [] });
    }
  });

  it("type-only modules have no value imports", () => {
    for (const file of ["src/services/api/creationTypes.ts", "src/config/world.config.ts", "src/config/events/eventWorld.config.ts"]) {
      expect(read(file)).not.toMatch(/^import (?!type\b)/m);
    }
  });

  it("FlowRoot does not pull in the world barrel or the 3D mapper", () => {
    const found = specifiers(read("src/components/ui/FlowRoot.tsx"));
    expect(found).not.toContain("@/core/world");
    expect(found.some((s) => s.includes("zoneRiverItems"))).toBe(false);
  });

  it("creates no per-zone three resources", () => {
    for (const file of ZONE_FILES) {
      expect({ file, hit: /new\s+\w*(Geometry|Material|Texture)\b/.test(read(file)) }).toEqual({ file, hit: false });
    }
  });

  it("never logs", () => {
    for (const file of ZONE_FILES) expect({ file, hit: /console\./.test(read(file)) }).toEqual({ file, hit: false });
  });

  it("never touches the owner token or auth headers on the client", () => {
    const pattern = /deviceOwnerToken|getDeviceOwnerVault|ownerToken|Authorization/;
    for (const file of [
      "src/services/api/zoneClient.ts",
      "src/services/api/zonePagination.ts",
      "src/components/ui/ZoneNavigator.tsx",
      ...NAV_FILES,
    ]) {
      expect({ file, hit: pattern.test(read(file)) }).toEqual({ file, hit: false });
    }
  });

  it("BX1 (MFW-110) the navigator files carry no coords, no private fields and never log", () => {
    for (const file of NAV_FILES) {
      const src = read(file);
      expect({ file, hit: /Coord\b|Coord[A-Z]|Vector3|toArray\(|private_?[wW]ish|ownerToken|owner_token/.test(src) }).toEqual({ file, hit: false });
      expect({ file, hit: /console\./.test(src) }).toEqual({ file, hit: false });
    }
  });

  it("the specifier regex works (self-check)", () => {
    const sample = ["im", "port { a } fr", "om \"./a\";\nex", "port * fr", "om '@/b';\nconst c = im", "port('./c');"].join("");
    expect(specifiers(sample)).toEqual(["./a", "@/b", "./c"]);
  });
});
