import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NewYearCountdown } from "./NewYearCountdown";

const TARGET = Date.parse(newYearCountdownConfig.countdownTargetAt);
const COPY = NEW_YEAR_COPY.countdown!;
/** The server-clock sync never answers: the offset stays 0 (device clock). */
const pendingFetch = (() => new Promise<Response>(() => {})) as unknown as typeof fetch;
const setVisibility = (v: "visible" | "hidden") =>
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });

function mountAt(nowMs: number) {
  vi.setSystemTime(nowMs);
  return render(<NewYearCountdown copy={COPY} targetAtMs={TARGET} timings={newYearCountdownConfig} fetch={pendingFetch} />);
}
const hud = () => screen.getByTestId("new-year-countdown");
const tick = (ms = 1000) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  useDeviceStore.setState({ reducedMotion: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setVisibility("visible");
});

describe("NewYearCountdown (MFW-147, backlog 17.22)", () => {
  it("CD1 (MFW-168) before the last minute: only the hours left (rounded up) and their unit; no days, clock, tail or note", () => {
    mountAt(TARGET - (3 * 86_400 + 2 * 3600 + 5 * 60 + 9) * 1000);
    expect(hud().dataset.countdownView).toBe("chip");
    const chip = hud().querySelector('[data-countdown-part="chip"]') as HTMLElement;
    expect(chip.getAttribute("aria-hidden")).toBe("true");
    expect(chip.dataset.countdownHours).toBe(String(3 * 24 + 3));
    expect(chip.textContent).toBe(`${3 * 24 + 3}${COPY.hoursUnit}`);
    for (const gone of ["วัน", ":", "สู่ปี 2027", COPY.thaiTimeNote]) expect(chip.textContent).not.toContain(gone);
  });

  it("CD2 ticks once a second, on the second boundary", () => {
    mountAt(TARGET - 120_000 - 400); // 400 ms into a second
    expect(hud().dataset.countdownSeconds).toBe("121");
    tick(399);
    expect(hud().dataset.countdownSeconds).toBe("121");
    tick(1 + 20); // the boundary plus the late margin
    expect(hud().dataset.countdownSeconds).toBe("120");
    tick(1000);
    expect(hud().dataset.countdownSeconds).toBe("119");
  });

  it("CD3 the final minute shows big numerals that pulse each second; then the banner at midnight", () => {
    mountAt(TARGET - 3_000);
    expect(hud().dataset.countdownView).toBe("numerals");
    const numerals = () => hud().querySelector('[data-countdown-part="numerals"] [data-countdown-pulse]') as HTMLElement;
    expect(numerals().textContent).toBe("3");
    expect(numerals().dataset.countdownPulse).toBe("on");
    expect(numerals().style.animation).toContain("countdown-pulse");
    tick(1020);
    expect(numerals().textContent).toBe("2");
    tick(2000);
    expect(hud().dataset.countdownView).toBe("banner");
    expect(hud().querySelector('[data-countdown-part="banner"]')!.textContent).toBe(COPY.greeting);
  });

  it("CD4 reduced motion: the numerals do not pulse or scale", () => {
    useDeviceStore.setState({ reducedMotion: true });
    mountAt(TARGET - 5_000);
    const n = hud().querySelector("[data-countdown-pulse]") as HTMLElement;
    expect(n.dataset.countdownPulse).toBe("off");
    expect(n.style.animation).toBe("");
  });

  it("CD5 the greeting phase shows the banner; after it nothing is drawn", () => {
    mountAt(TARGET + newYearCountdownConfig.showMs + 1000);
    expect(hud().dataset.countdownView).toBe("banner");
    tick(newYearCountdownConfig.greetingEndMs);
    expect(hud().dataset.countdownView).toBe("none");
    expect(hud().querySelector("[data-countdown-part]")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("CD6 screen readers: one polite region that changes at most once a minute", () => {
    mountAt(TARGET - 3_600_000 - 30_000);
    const live = screen.getByRole("status");
    expect(live.getAttribute("aria-live")).toBe("polite");
    const first = live.textContent;
    expect(first).toBe("อีก 0 วัน 01:01 สู่ปี 2027");
    tick(29_000);
    expect(live.textContent).toBe(first);
    tick(2_000);
    expect(live.textContent).toBe("อีก 0 วัน 01:00 สู่ปี 2027");
  });

  it("CD7 paused while the tab is hidden; re-reads the clock when shown", () => {
    mountAt(TARGET - 600_000);
    expect(hud().dataset.countdownSeconds).toBe("600");
    setVisibility("hidden");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(vi.getTimerCount()).toBe(0);
    tick(5_000);
    expect(hud().dataset.countdownSeconds).toBe("600");
    setVisibility("visible");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(hud().dataset.countdownSeconds).toBe("595");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("CD8 never takes a touch; the sky centrepiece below the HUD column (md: left of the side panel), big clock (MFW-165)", () => {
    mountAt(TARGET - 600_000);
    expect(hud().className).toContain("pointer-events-none");
    expect(hud().className).toContain("fixed");
    expect(hud().className).toContain("top-[max(28dvh,11rem)]");
    expect(hud().className).toContain("md:right-");
    const hours = hud().querySelector('[data-countdown-part="chip"] span:nth-child(1)')!;
    expect(hours.textContent).toBe("1");
    expect(hours.className).toContain("text-[3.5rem]");
  });
});
