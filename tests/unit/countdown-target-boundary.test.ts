// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COUNTDOWN_TARGET_OVERRIDE_ENV } from "../../src/config/countdownOverride.config";
import { resolveCountdownTargetMs } from "../../src/services/api/countdownTarget";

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

const REAL = 1_798_736_400_000;
const OVERRIDE = "2026-12-10T21:00:00+07:00";

describe("countdown target boundary (MFW-146)", () => {
  it("CB1 only the server resolver imports the override config", () => {
    const importers = srcFiles.filter((f) => /countdownOverride\.config["']/.test(readFileSync(f, "utf8"))).map(rel);
    expect(importers).toEqual(["src/services/api/countdownTarget.ts"]);
  });

  it("CB2 only page.tsx imports the resolver, and no server file is a client module", () => {
    const importers = srcFiles
      .filter((f) => {
        const text = readFileSync(f, "utf8");
        return (
          /from\s+["']@\/services\/api\/countdownTarget["']/.test(text) ||
          (f.includes("/services/api/") && /from\s+["']\.\/countdownTarget["']/.test(text))
        );
      })
      .map(rel)
      .sort();
    expect(importers).toEqual(["src/app/page.tsx"]);
    for (const f of [
      "src/config/countdownOverride.config.ts",
      "src/services/api/countdownTarget.ts",
      "src/services/api/serverTime.ts",
      "src/app/api/time/route.ts",
      "src/app/page.tsx",
    ]) {
      expect(read(f).trimStart().startsWith('"use client"'), f).toBe(false);
    }
    const index = read("src/services/api/index.ts");
    expect(index).not.toContain("countdownTarget");
    expect(index).not.toContain('serverTime"');
  });

  it("CB3 the env var name is server-only", () => {
    expect(COUNTDOWN_TARGET_OVERRIDE_ENV).toBe("MFW_COUNTDOWN_TARGET_OVERRIDE");
    expect(COUNTDOWN_TARGET_OVERRIDE_ENV.startsWith("NEXT_PUBLIC_")).toBe(false);
    const withName = srcFiles.filter((f) => readFileSync(f, "utf8").includes("MFW_COUNTDOWN_TARGET_OVERRIDE")).map(rel);
    expect(withName).toEqual(["src/config/countdownOverride.config.ts"]);
    for (const f of srcFiles) expect(readFileSync(f, "utf8"), rel(f)).not.toContain("NEXT_PUBLIC_MFW_COUNTDOWN");
    expect(read("next.config.ts")).not.toContain("MFW_COUNTDOWN_TARGET_OVERRIDE");
    expect(read("src/config/countdownOverride.config.ts")).not.toMatch(/process\.env|NEXT_PUBLIC/);
    expect(read("src/services/api/countdownTarget.ts")).not.toMatch(/NEXT_PUBLIC/);
  });

  it("CB4 production ignores the env", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv(COUNTDOWN_TARGET_OVERRIDE_ENV, OVERRIDE);
    expect(resolveCountdownTargetMs()).toBe(REAL);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(resolveCountdownTargetMs()).toBe(Date.parse(OVERRIDE));
  });

  it("CB5 the resolver never reads the request", () => {
    expect(read("src/services/api/countdownTarget.ts")).not.toMatch(
      /next\/headers|cookies\(|headers\(|searchParams|nextUrl|Request\b/,
    );
  });

  it("CB6 the client bundle never reaches the server modules", () => {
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
    expect(reached.has("src/services/api/countdownTarget.ts")).toBe(false);
    expect(reached.has("src/config/countdownOverride.config.ts")).toBe(false);
    expect(reached.has("src/services/api/serverTime.ts")).toBe(false);
    expect(reached.has("src/components/ui/useServerClock.ts")).toBe(true);
    expect(reached.has("src/services/api/serverTimeClient.ts")).toBe(true);
  });

  it("CB7 the time route touches no DB, env or private data", () => {
    for (const f of ["src/app/api/time/route.ts", "src/services/api/serverTime.ts"]) {
      expect(read(f), f).not.toMatch(/supabase|creationRepository|process\.env|owner_?token|private_?wish/i);
    }
  });

  it("CB8 page.tsx resolves the target per request, after io()", () => {
    const page = read("src/app/page.tsx");
    expect(page).toContain("countdownTargetAtMs={resolveCountdownTargetMs()}");
    expect(page.indexOf("resolveCountdownTargetMs(")).toBeGreaterThan(page.indexOf("await io()"));
  });

  it("CB9 docs/ci.md explains the override", () => {
    expect(read("docs/ci.md")).toContain("MFW_COUNTDOWN_TARGET_OVERRIDE");
  });
});
