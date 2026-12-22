import { describe, expect, it } from "vitest";
import type { FestivalEventId } from "@/config/events";
import { CUSTOMIZER_COPY } from "@/config/customizer.config";
import { SCENE_TAP_HINT_COPY } from "@/config/gimmicks.config";
import { INSPECT_POPUP_COPY } from "@/config/inspect.config";
import { MY_CREATIONS_COPY } from "@/config/myCreations.config";
import { OWNER_SWITCH_COPY, OWNER_WISH_COPY } from "@/config/ownerWish.config";
import { RITUAL_COPY } from "@/config/ritual.config";
import { CREATE_ENTRY_COPY, FLOW_STEP_COPY } from "@/config/ui.config";
import { WISH_COPY } from "@/config/wish.config";
import { ZONE_NAV_COPY } from "@/config/zoneNav.config";
import { CHRISTMAS_COPY } from "./christmas.copy";
import { EVENT_COPY, getEventCopy } from "./eventCopy.config";
import { LOY_KRATHONG_COPY } from "./loyKrathong.copy";
import { NEW_YEAR_COPY } from "./newYear.copy";

const FORBIDDEN_WORDS: Partial<Record<FestivalEventId, readonly string[]>> = {
  christmas: ["กระทง", "สายน้ำ", "คุ้งน้ำ", "ลอย"],
  new_year: ["กระทง", "สายน้ำ", "คุ้งน้ำ", "คริสต์มาส", "ของประดับ"],
};

function copyStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(copyStrings);
}

function keyPaths(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value)
    .flatMap(([k, v]) => keyPaths(v, prefix === "" ? k : `${prefix}.${k}`))
    .sort();
}

function frozenViolations(value: unknown, path = "$"): string[] {
  if (value === null || typeof value !== "object") return [];
  const own = Object.isFrozen(value) ? [] : [path];
  return own.concat(Object.entries(value).flatMap(([k, v]) => frozenViolations(v, `${path}.${k}`)));
}

const entries = Object.entries(EVENT_COPY) as [FestivalEventId, NonNullable<(typeof EVENT_COPY)[FestivalEventId]>][];

describe("per-event copy table (MFW-91)", () => {
  it("EC1 the Loy entry is built from the existing constants", () => {
    const l = LOY_KRATHONG_COPY;
    expect(l.ritual).toBe(RITUAL_COPY);
    expect(l.flowSteps).toBe(FLOW_STEP_COPY);
    expect(l.wish).toBe(WISH_COPY);
    expect(l.myCreations).toBe(MY_CREATIONS_COPY);
    expect(l.ownerWish).toBe(OWNER_WISH_COPY);
    expect(l.ownerSwitch).toBe(OWNER_SWITCH_COPY);
    expect(l.sceneTapHint).toBe(SCENE_TAP_HINT_COPY.scene3d);
    for (const k of Object.keys(l.customizer) as (keyof typeof l.customizer)[]) expect(l.customizer[k]).toBe(CUSTOMIZER_COPY[k]);
    for (const k of Object.keys(l.inspect) as (keyof typeof l.inspect)[]) expect(l.inspect[k]).toBe(INSPECT_POPUP_COPY[k]);
    expect(l.zoneNav).toEqual({ ...ZONE_NAV_COPY, vertical: null });
    expect(l.findMyIcon).toBe("krathong");
    expect(l.create).toBe(CREATE_ENTRY_COPY);
  });

  it("EC2 no forbidden word in an event's strings", () => {
    for (const [event, words] of Object.entries(FORBIDDEN_WORDS) as [FestivalEventId, readonly string[]][]) {
      for (const s of copyStrings(EVENT_COPY[event]!)) {
        for (const w of words) expect(s.includes(w), `${event}: "${s}" contains ${w}`).toBe(false);
      }
    }
  });

  it("EC3 every string is non-empty", () => {
    for (const [event, copy] of entries) {
      for (const s of copyStrings(copy)) expect(s.trim().length, `${event}: "${s}"`).toBeGreaterThan(0);
    }
  });

  it("EC4 every entry has the Loy shape", () => {
    const strip = (paths: string[]) => paths.filter((p) => !p.startsWith("zoneNav.vertical") && !p.startsWith("countdown"));
    const loy = strip(keyPaths(LOY_KRATHONG_COPY));
    for (const [, copy] of entries) {
      expect(strip(keyPaths(copy))).toEqual(loy);
      expect(Object.keys(copy.customizer)).toHaveLength(9);
      expect(Object.keys(copy.inspect)).toHaveLength(5);
    }
  });

  it("EC5 the table and the fallback", () => {
    expect(Object.keys(EVENT_COPY)).toEqual(["loy_krathong", "christmas", "new_year"]);
    expect(getEventCopy("christmas")).toBe(CHRISTMAS_COPY);
    expect(getEventCopy("loy_krathong")).toBe(LOY_KRATHONG_COPY);
    expect(getEventCopy("new_year")).toBe(NEW_YEAR_COPY);
    expect(getEventCopy("songkran")).toBe(LOY_KRATHONG_COPY);
    expect(getEventCopy(null)).toBe(LOY_KRATHONG_COPY);
  });

  it("EC6 entries are deeply frozen", () => {
    expect(frozenViolations(LOY_KRATHONG_COPY)).toEqual([]);
    expect(frozenViolations(CHRISTMAS_COPY)).toEqual([]);
    expect(frozenViolations(NEW_YEAR_COPY)).toEqual([]);
  });

  it("EC7 the flow buttons keep their name", () => {
    for (const [, copy] of entries) {
      expect(copy.customizer.done).toBe("ถัดไป");
      expect(copy.wish.submit).toBe("ถัดไป");
    }
  });

  it("EC8 christmas pins", () => {
    expect(CHRISTMAS_COPY.zoneNav.vertical).toEqual({ up: "ขึ้นไปชั้นบน", down: "ลงไปชั้นล่าง" });
    expect(CHRISTMAS_COPY.findMyIcon).toBe("ornament");
    expect(CHRISTMAS_COPY.customizer.panelLabel).toBe("แต่งของประดับ");
    expect(CHRISTMAS_COPY.myCreations.title).toBe("ของประดับของฉัน");
  });

  it("EC9 the create entry labels (MFW-154)", () => {
    expect(LOY_KRATHONG_COPY.create).toEqual({ start: "ลอยกระทง", cancel: "กลับไปดูแม่น้ำ", visit: null });
    expect(CHRISTMAS_COPY.create).toEqual({ start: "ประดับต้นคริสต์มาส", cancel: "กลับไปดูต้นคริสต์มาส", visit: "ดูต้นไม้" });
    expect(NEW_YEAR_COPY.create).toEqual({ start: "แต่งดาวแห่งการเริ่มต้น", cancel: "กลับไปดูท้องฟ้า", visit: "ดูท้องฟ้า" });
  });
});

describe("rate-limited copy (MFW-121)", () => {
  it("EC-RL1 every entry has the calm lines; Christmas words the hang line itself", () => {
    for (const [, copy] of entries) {
      expect(copy.ritual.errors.rate_limited).not.toBe("");
      expect(copy.inspect.reportRateLimited).not.toBe("");
    }
    expect(CHRISTMAS_COPY.ritual.errors.rate_limited).not.toBe(RITUAL_COPY.errors.rate_limited);
  });

  it("NY1 new_year pins (MFW-134)", () => {
    const c = NEW_YEAR_COPY;
    expect(c.flowSteps.CUSTOMIZE_OBJECT.title).toBe("แต่งดาวแห่งการเริ่มต้น");
    expect(c.customizer.panelLabel).toBe("แต่งดาวแห่งการเริ่มต้น");
    expect(c.create.start).toBe("แต่งดาวแห่งการเริ่มต้น");
    expect(c.ritual.releaseButton).toBe("ส่งดาว");
    expect(c.flowSteps.RITUAL_RELEASE.title).toBe("ส่งดาว");
    expect(c.myCreations.title).toBe("ดาวของฉัน");
    expect(c.create.cancel).toContain("ดูท้องฟ้า");
    expect(c.findMyIcon).toBe("star");
    expect(c.customizer.done).toBe("ถัดไป");
    expect(c.wish.submit).toBe("ถัดไป");
    expect(c.zoneNav.vertical).toEqual({ up: "ขึ้นไปบนท้องฟ้า", down: "ลงมาที่ลาน" });
    expect(LOY_KRATHONG_COPY.countdown).toBeNull();
    expect(CHRISTMAS_COPY.countdown).toBeNull();
  });

  it("NY2 every copy key the other events have exists for new_year", () => {
    const strip = (paths: string[]) => paths.filter((p) => !p.startsWith("zoneNav.vertical") && !p.startsWith("countdown"));
    const ny = new Set(keyPaths(NEW_YEAR_COPY));
    for (const other of [LOY_KRATHONG_COPY, CHRISTMAS_COPY]) {
      for (const p of strip(keyPaths(other))) expect(ny.has(p), p).toBe(true);
    }
    expect(NEW_YEAR_COPY.zoneNav.vertical).not.toBeNull();
    expect(NEW_YEAR_COPY.countdown).not.toBeNull();
    expect(Object.keys(NEW_YEAR_COPY.ritual.errors).sort()).toEqual(Object.keys(LOY_KRATHONG_COPY.ritual.errors).sort());
  });

  it("NY3 new_year talks about stars, the sky and 2027", () => {
    const all = copyStrings(NEW_YEAR_COPY);
    for (const w of ["ดาว", "ท้องฟ้า", "2027"]) expect(all.some((s) => s.includes(w)), w).toBe(true);
    for (const s of all) {
      for (const w of ["กระทง", "คริสต์มาส", "ของประดับ", "แขวน"]) expect(s.includes(w), `"${s}" contains ${w}`).toBe(false);
    }
  });

  it("NY4 countdown block", () => {
    const cd = NEW_YEAR_COPY.countdown!;
    for (const w of ["{days}", "{time}", "2027"]) expect(cd.chip).toContain(w);
    expect(cd.finalMinute).toContain("{seconds}");
    expect(cd.thaiTimeNote).toBe("เวลาประเทศไทย");
    expect([cd.hoursUnit, cd.minutesUnit, cd.secondsUnit]).toEqual(["ชั่วโมง", "นาที", "วินาที"]); // MFW-171
    expect(cd.greeting).toBe("สวัสดีปีใหม่ 2027");
  });
});

describe("loading screen copy (MFW-162)", () => {
  it("EC-L1 each built event has a Thai status line and festival greetings naming its festival", () => {
    const named: Record<"loy_krathong" | "christmas" | "new_year", string> = {
      loy_krathong: "ลอยกระทง",
      christmas: "คริสต์มาส",
      new_year: "ปีใหม่",
    };
    for (const [id, name] of Object.entries(named) as [keyof typeof named, string][]) {
      const { status, greetings } = EVENT_COPY[id]!.loading;
      expect(status).toMatch(/[฀-๿]/);
      expect(greetings.length).toBeGreaterThanOrEqual(1);
      for (const g of greetings) expect(g.trim().length).toBeGreaterThan(0);
      expect(greetings[0]).toContain(name);
      expect(new Set(greetings).size).toBe(greetings.length);
    }
  });
});
