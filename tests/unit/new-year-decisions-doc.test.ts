// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import keysJson from "../../docs/backlog-keys.json";
import { openQuestionsFor } from "../../scripts/jira-lib.mjs";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

function rowsOf(md: string): Map<number, string[]> {
  const rows = new Map<number, string[]>();
  for (const line of md.split("\n")) {
    if (!/^\| (\d+) \|/.test(line)) continue;
    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
    rows.set(Number(cells[0]), cells);
  }
  return rows;
}

function labelRow(rows: Map<number, string[]>, label: string) {
  return [...rows.values()].filter((c) => c[1].startsWith(`(L17 ${label}) `));
}

const DECIDED = ["window", "core", "countdown", "2027 tap", "launchpads", "plaza", "reuse"];
const OPEN = Array.from({ length: 16 }, (_, i) => `N${i + 1}`);
const L17_KEYS = Object.entries(keysJson as Record<string, string>)
  .filter(([k]) => k === "L17" || k.startsWith("17."))
  .map(([, v]) => v);

const md = read("docs/spec/open-questions.md");
const rows = rowsOf(md);

describe("New Year decisions in the spec (MFW-126)", () => {
  it("NY1 has exactly one row per L17 label", () => {
    for (const label of [...DECIDED, ...OPEN]) {
      expect(labelRow(rows, label), label).toHaveLength(1);
    }
  });

  it("NY2 numbers rows 1..N without gaps and keeps four cells in the new rows", () => {
    const nums = [...rows.keys()];
    const n = nums.length;
    expect(n).toBeGreaterThanOrEqual(99);
    expect(nums).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    for (const [num, cells] of rows) {
      if (num >= 77) expect(cells, `row ${num}`).toHaveLength(4);
    }
  });

  it("NY3 records the decided rows", () => {
    for (const label of DECIDED) {
      expect(labelRow(rows, label)[0][3], label).toMatch(/\bDecided in MFW-126\b/);
    }
    const has = (row: number, strs: string[]) => {
      const t = rows.get(row)!.join(" | ");
      for (const s of strs) expect(t, `row ${row}: ${s}`).toContain(s);
    };
    has(77, ["28 Dec 2026", "5 Jan 2027", "Asia/Bangkok", "Supersedes"]);
    has(78, ["PlanarZoneCoord", "sky row n", "≤ 80"]);
    has(79, ["2027-01-01 00:00 +07"]);
    has(80, ["confetti"]);
    has(81, ["sky launches"]);
    has(82, ["Christmas shell"]);
    has(83, ["L16"]);
  });

  it("NY4 parks no L17 card", () => {
    for (const key of L17_KEYS) {
      const open = (openQuestionsFor(md, key) as { question: string; resolved?: boolean }[]).filter(
        (q) => !q.resolved && q.question.startsWith("(L17 "),
      );
      expect(open, key).toHaveLength(0);
    }
  });

  it("NY5 every open N row states its default and names no Jira key", () => {
    for (const label of OPEN) {
      const row = labelRow(rows, label)[0];
      expect(row[3], label).toContain("Default (DRAFT, built meanwhile):");
      expect(row.join(" | "), label).not.toMatch(/MFW-\d+/);
    }
  });

  it("NY6 newYear.config.ts comment records the decision", () => {
    const src = read("src/config/events/newYear.config.ts");
    const comment = src.split("\n").find((l) => l.includes("Date windows")) ?? "";
    expect(comment).toContain("open question 77");
    expect(comment).toContain("31 Dec – 1 Jan");
    expect(comment).not.toContain("DRAFT");
    expect(src).toContain("2026-12-28T00:00:00+07:00");
    expect(src).toContain("2027-01-06T00:00:00+07:00");
  });

  it("CL1 CLAUDE.md says New Year is being built and keeps the invariants", () => {
    const c = read("CLAUDE.md");
    for (const s of [
      "docs/plans/L17-new-year.md",
      "open questions 77–99",
      "New Year are no longer stubs",
      "docs/plans/L16-christmas.md",
      "open questions 48–76",
      "data_scope",
      "## Non-negotiable invariants",
      "## Environment facts",
      "**A. Parametric coordinates only.**",
      "**B. 3D reads the stored coord; positions are derived at render time.**",
      "**C. No private data on public paths.**",
      "**D. Ownership table stays private; RLS everywhere.**",
      "**E. Mobile performance budget.**",
      "**F. Reduced motion + quality tiers.**",
      "**G. Moderation before anything goes public.**",
    ]) {
      expect(c, s).toContain(s);
    }
  });

  it("RM1 roadmap §1.1.3 note is updated", () => {
    const text = read("docs/spec/01-roadmap.md");
    const sect = text.slice(text.indexOf("### 1.1.3"), text.indexOf("### 1.1.4"));
    const note = sect
      .split("\n")
      .filter((l) => l.startsWith("> "))
      .join("\n");
    for (const s of [
      "L17",
      "docs/plans/L17-new-year.md",
      "ข้อ 77–99",
      "28 ธ.ค. 2026 – 5 ม.ค. 2027",
      "2027-01-01 00:00 +07",
    ]) {
      expect(note, s).toContain(s);
    }
  });
});
