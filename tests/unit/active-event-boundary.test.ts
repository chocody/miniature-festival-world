// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_EVENT_OVERRIDE, ACTIVE_EVENT_OVERRIDE_ENV } from "../../src/config/activeEvent.config";
import { PREVIEW_EVENT_QUERY_PARAM } from "../../src/config/previewEventChooser.config";
import { resolvePageActiveEvent, resolveServerActiveEvent } from "../../src/services/api/activeEvent";
import { E2E_EVENT_ID } from "../e2e/fixtures/zoneFixtures";
import { E2E_EVENT_PROJECTS } from "../../playwright.config";

const STATIC_IMPORT = /(?:^|[\n;])\s*(import|export)\s+([^;"']*?)\s*from\s*["']([^"']+)["']/g;
const SIDE_EFFECT_IMPORT = /(?:^|[\n;])\s*import\s*["']([^"']+)["']/g;

/** Specifiers of static VALUE imports/re-exports (type-only imports and dynamic import() are skipped). */
function staticValueSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(STATIC_IMPORT)) {
    const clause = m[2].trim();
    if (/^type\b/.test(clause)) continue;
    const named = /^\{([\s\S]*)\}$/.exec(clause);
    if (named) {
      const members = named[1].split(",").map((x) => x.trim()).filter(Boolean);
      if (members.length > 0 && members.every((x) => x.startsWith("type "))) continue;
    }
    out.push(m[3]);
  }
  for (const m of source.matchAll(SIDE_EFFECT_IMPORT)) out.push(m[1]);
  return out;
}

const ROOT = join(__dirname, "..", "..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const rel = (p: string) => relative(ROOT, p).split("\\").join("/");
const isCode = (p: string) => /\.(ts|tsx)$/.test(p) && !/\.test\.(ts|tsx)$/.test(p);
const srcFiles = walk(join(ROOT, "src")).filter(isCode);
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

function resolveLocal(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (base === null) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile() && /\.tsx?$/.test(candidate)) return candidate;
  }
  return null;
}

afterEach(() => vi.unstubAllEnvs());

describe("active event boundary", () => {
  it("only the server resolver imports the override", () => {
    const importers = srcFiles.filter((f) => /activeEvent\.config["']/.test(readFileSync(f, "utf8"))).map(rel);
    expect(importers).toEqual(["src/services/api/activeEvent.ts"]);
  });

  it("no client module reaches the server resolver", () => {
    const importers = srcFiles
      .filter((f) => {
        const text = readFileSync(f, "utf8");
        return (
          /from\s+["']@\/services\/api\/activeEvent["']/.test(text) ||
          (f.includes("/services/api/") && /from\s+["']\.\/activeEvent["']/.test(text))
        );
      })
      .map(rel)
      .filter((f) => f !== "src/services/api/activeEvent.ts")
      .sort();
    expect(importers).toEqual(["src/app/page.tsx", "src/services/api/createCreation.ts"]);
    for (const f of [
      "src/config/activeEvent.config.ts",
      "src/services/api/activeEvent.ts",
      "src/app/page.tsx",
      "src/components/ui/ActiveEventView.tsx",
      "src/components/ui/NoActiveEventScreen.tsx",
      "src/components/ui/PreviewEventChooser.tsx",
      "src/config/previewEventChooser.config.ts",
      "src/core/events/previewChooser.ts",
    ]) {
      expect(read(f).trimStart().startsWith('"use client"')).toBe(false);
    }
    expect(read("src/services/api/index.ts")).not.toContain("activeEvent");
  });

  it("the env var name is server-only", () => {
    expect(ACTIVE_EVENT_OVERRIDE_ENV).toBe("MFW_ACTIVE_EVENT_OVERRIDE");
    expect(ACTIVE_EVENT_OVERRIDE_ENV.startsWith("NEXT_PUBLIC_")).toBe(false);
    const withName = srcFiles.filter((f) => readFileSync(f, "utf8").includes("MFW_ACTIVE_EVENT_OVERRIDE")).map(rel);
    expect(withName).toEqual(["src/config/activeEvent.config.ts"]);
    for (const f of srcFiles) expect(readFileSync(f, "utf8"), rel(f)).not.toContain("NEXT_PUBLIC_MFW_ACTIVE_EVENT");
    expect(read("next.config.ts")).not.toContain("MFW_ACTIVE_EVENT_OVERRIDE");
    expect(read("src/config/activeEvent.config.ts")).not.toMatch(/process\.env|NEXT_PUBLIC/);
    expect(read("src/services/api/activeEvent.ts")).not.toMatch(/NEXT_PUBLIC/);
  });

  it("production ignores the env", () => {
    const t = Date.parse("2026-12-01T12:00:00+07:00");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv(ACTIVE_EVENT_OVERRIDE_ENV, "christmas");
    // MFW-159: no constant; 1 Dec is nearest Loy Krathong (ended 25 Nov), whatever the env says.
    expect(resolveServerActiveEvent(t)).toEqual({ kind: "active", eventId: "loy_krathong", source: "nearby" });
    expect(resolveServerActiveEvent(t, { constantOverride: "loy_krathong" })).toEqual({
      kind: "active",
      eventId: "loy_krathong",
      source: "override",
    });
    expect(resolveServerActiveEvent(t, { nearbyMs: 0 }).kind).toBe("none");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(resolveServerActiveEvent(t)).toMatchObject({ kind: "active", eventId: "christmas" });
  });

  it("the resolver never reads the request itself", () => {
    expect(read("src/services/api/activeEvent.ts")).not.toMatch(
      /next\/headers|cookies\(|headers\(|searchParams|nextUrl|Request\b/,
    );
  });

  it("the client bundle never reaches the resolver", () => {
    const clientFiles = srcFiles.filter((f) => readFileSync(f, "utf8").trimStart().startsWith('"use client"'));
    expect(clientFiles.length).toBeGreaterThan(0);
    const seen = new Set<string>(clientFiles);
    const queue = [...clientFiles];
    while (queue.length > 0) {
      const file = queue.shift()!;
      for (const spec of staticValueSpecifiers(readFileSync(file, "utf8"))) {
        const next = resolveLocal(spec, file);
        if (next !== null && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    const reached = new Set([...seen].map(rel));
    expect(reached.has("src/services/api/activeEvent.ts")).toBe(false);
    expect(reached.has("src/config/activeEvent.config.ts")).toBe(false);
    expect(reached.has("src/components/ui/PreviewEventChooser.tsx")).toBe(false);
    expect(reached.has("src/core/events/previewChooser.ts")).toBe(false);
    for (const f of clientFiles) expect(readFileSync(f, "utf8"), rel(f)).not.toContain("PreviewEventChooser");
    expect(reached.has("src/components/ui/FlowRoot.tsx")).toBe(true);
    expect(reached.has("src/services/api/zoneClient.ts")).toBe(true);
  });

  it("no selector or Coming Soon copy is left in src/components or src/app", () => {
    const banned = ["Coming Soon", "EventSelector", "เลือกเทศกาล", "LANDING_EVENT_SELECT", "SELECT_EVENT"];
    const files = srcFiles.map(rel).filter((f) => f.startsWith("src/components/") || f.startsWith("src/app/"));
    for (const f of files) for (const word of banned) expect(read(f), `${f} contains ${word}`).not.toContain(word);
  });

  it("e2e active event: no code constant; the Loy suite pins it through the env (MFW-159)", () => {
    expect(ACTIVE_EVENT_OVERRIDE).toBeNull();
    expect(E2E_EVENT_PROJECTS[0].eventId).toBe(E2E_EVENT_ID);
  });

  it("AEB1 production honours the query and renders the chooser (MFW-159)", async () => {
    const t = Date.parse("2026-12-01T12:00:00+07:00");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv(ACTIVE_EVENT_OVERRIDE_ENV, "new_year");
    const r = await resolvePageActiveEvent(t, Promise.resolve({ event: "christmas" }));
    expect(r.resolution).toEqual({ kind: "active", eventId: "christmas", source: "override" });
    expect(r.chooser.options.map((o) => o.eventId)).toEqual(["loy_krathong", "christmas"]);
  });

  it("AEB2 preview honours the query", async () => {
    const t = Date.parse("2026-12-01T12:00:00+07:00");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv(ACTIVE_EVENT_OVERRIDE_ENV, "");
    const r = await resolvePageActiveEvent(t, Promise.resolve({ event: "christmas" }));
    expect(r.resolution).toMatchObject({ kind: "active", eventId: "christmas" });
    expect(r.chooser).not.toBeNull();
  });

  it("AEB3 unknown ids fail closed", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const r = await resolvePageActiveEvent(Date.now(), Promise.resolve({ event: "nope" }));
    expect(r.resolution.kind).toBe("none");
  });

  it("AEB4 only page.tsx reads the query", () => {
    const importers = ["src/app/page.tsx", "src/services/api/createCreation.ts"];
    const reading = importers.filter((f) => read(f).includes("searchParams") && read(f).includes("resolvePageActiveEvent"));
    expect(reading).toEqual(["src/app/page.tsx"]);
    expect(read("src/services/api/createCreation.ts")).not.toMatch(/searchParams|resolvePageActiveEvent/);
  });

  it("AEB6 docs/ci.md explains preview links per festival", () => {
    const doc = read("docs/ci.md");
    expect(doc).toContain("## Preview links per festival");
    expect(doc).toContain("?event=christmas");
    expect(doc).toContain("?event=loy_krathong");
  });

  it("AEB7 the query param is not public", () => {
    expect(PREVIEW_EVENT_QUERY_PARAM).toBe("event");
    for (const f of ["src/components/ui/PreviewEventChooser.tsx", "src/config/previewEventChooser.config.ts", "src/core/events/previewChooser.ts"]) {
      expect(read(f), f).not.toMatch(/NEXT_PUBLIC|process\.env/);
    }
  });

  it("BD1 the feature flag is never public and never read from the client", () => {
    expect(read("src/config/featureFlags.config.ts")).not.toMatch(/process\.env|VERCEL_ENV|NEXT_PUBLIC/);
    for (const f of srcFiles) expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(/NEXT_PUBLIC_\w*(EVENT_FLAG|FEATURE_FLAG)/);
    for (const f of srcFiles) {
      const text = readFileSync(f, "utf8");
      if (!text.trimStart().startsWith('"use client"')) continue;
      for (const m of text.matchAll(STATIC_IMPORT)) {
        const clause = m[2];
        if (/^type\b/.test(clause.trim())) continue;
        expect(clause, `${rel(f)} imports resolveEventFeatureFlags`).not.toContain("resolveEventFeatureFlags");
      }
    }
  });
});
