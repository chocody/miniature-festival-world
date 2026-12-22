import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTDOWN_FAINT_OPACITY, COUNTDOWN_HUD } from "@/config/countdownHud.config";
import { newYearCountdownConfig, newYearShowReplayConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { digitLine, digitStars } from "@/core/events/countdownDigits";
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
const part = (name: string) => hud().querySelector(`[data-countdown-part="${name}"]`) as HTMLElement;
const unitOf = (name: string) => part("chip").querySelector(`[data-countdown-unit="${name}"]`) as HTMLElement;
const digitsIn = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[data-countdown-digit]")];
/** The digit's line as drawn, not as declared. */
const drawn = (digit: HTMLElement) => digit.querySelector("polyline")!.getAttribute("points");
const lineOf = (digit: number) => digitLine(digitStars(digit));

/** Animation frames run by hand: `frame(at)` runs every waiting callback with that timestamp. */
let frames = new Map<number, FrameRequestCallback>();
const frame = (at: number) => {
  const due = [...frames.values()];
  frames.clear();
  act(() => due.forEach((cb) => cb(at)));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  useDeviceStore.setState({ reducedMotion: false, qualityTier: "HIGH" });
  frames = new Map();
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => (frames.set(++id, cb), id));
  vi.stubGlobal("cancelAnimationFrame", (n: number) => void frames.delete(n));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setVisibility("visible");
});

describe("NewYearCountdown (MFW-147, backlog 17.22)", () => {
  it("CD1 (MFW-171) before the last minute: hours (days folded in), minutes and seconds as digits with their units", () => {
    mountAt(TARGET - (3 * 86_400 + 2 * 3600 + 5 * 60 + 9) * 1000);
    expect(hud().dataset.countdownView).toBe("chip");
    const chip = part("chip");
    expect(chip.getAttribute("aria-hidden")).toBe("true");
    expect(chip.dataset.countdownHours).toBe("74");
    const read = (name: string) => [unitOf(name).dataset.countdownValue, digitsIn(unitOf(name)).map((d) => d.dataset.countdownDigit).join(""), unitOf(name).textContent];
    expect(read("hours")).toEqual(["74", "74", COPY.hoursUnit]);
    expect(read("minutes")).toEqual(["5", "05", COPY.minutesUnit]);
    expect(read("seconds")).toEqual(["9", "09", COPY.secondsUnit]);
    expect(digitsIn(chip).map(drawn)).toEqual([7, 4, 0, 5, 0, 9].map(lineOf));
  });

  it("CD1b three-digit hours (an early preview) get three digits and a width that fits their column", () => {
    mountAt(TARGET - (228 * 3600 + 12 * 60 + 34) * 1000);
    expect(digitsIn(unitOf("hours")).map((d) => d.dataset.countdownDigit)).toEqual(["2", "2", "8"]);
    expect(Number(part("chip").style.getPropertyValue("--cd-fit"))).toBeCloseTo(3.72 / 1.6, 6);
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

  it("CD3 the final minute counts in one gold number; below ten only the ones stay; then one burst and the banner at midnight", () => {
    mountAt(TARGET - 11_000);
    expect(hud().dataset.countdownView).toBe("numerals");
    const numerals = () => part("numerals");
    const tens = () => numerals().querySelector("[data-countdown-tens]") as HTMLElement;
    expect(numerals().dataset.countdownValue).toBe("11");
    expect(numerals().dataset.countdownPulse).toBe("on");
    expect(numerals().className).toContain("text-sky-gold");
    expect(numerals().textContent).toBe(COPY.thaiTimeNote);
    expect(tens().style.opacity).toBe("1");
    tick(2020);
    expect(numerals().dataset.countdownValue).toBe("9");
    expect(digitsIn(numerals())[1].dataset.countdownDigit).toBe("9");
    expect(tens().dataset.countdownTens).toBe("off");
    expect(tens().style.opacity).toBe("0");
    expect(hud().querySelector("[data-countdown-burst]")).toBeNull();
    tick(9000);
    expect(hud().dataset.countdownView).toBe("banner");
    expect(part("banner").textContent).toBe(COPY.greeting);
    expect(hud().querySelectorAll("[data-countdown-burst] > span")).toHaveLength(COUNTDOWN_HUD.burstStars);
    tick(2000);
    expect(hud().querySelector("[data-countdown-burst]")).toBeNull();
    expect(part("banner").textContent).toBe(COPY.greeting);
  });

  it("CD3b (MFW-171) a tick glides only the digit that changed, and it lands exactly on the new shape", () => {
    mountAt(TARGET - (7200 + 12 * 60 + 34) * 1000); // 02:12:34
    const all = digitsIn(part("chip"));
    const stars = all.map((d) => d.querySelector("path")!);
    tick(1020);
    expect(all.map((d) => d.dataset.countdownDigit).join("")).toBe("021233");
    expect(frames.size).toBe(1);
    frame(5000);
    frame(5000 + COUNTDOWN_HUD.glideMs / 3);
    expect(drawn(all[5])).not.toBe(lineOf(4));
    expect(drawn(all[5])).not.toBe(lineOf(3));
    expect(all.slice(0, 5).map(drawn)).toEqual([0, 2, 1, 2, 3].map(lineOf));
    frame(5000 + COUNTDOWN_HUD.glideMs);
    expect(drawn(all[5])).toBe(lineOf(3));
    expect(frames.size).toBe(0);
    // The same elements the whole time: nothing was rebuilt.
    expect(digitsIn(part("chip")).map((d) => d.querySelector("path")!)).toEqual(stars);
  });

  it("CD3c a tick during a glide starts from where the stars are, and unmounting stops the frames", () => {
    mountAt(TARGET - 134_000); // 02:14
    const ones = digitsIn(unitOf("seconds"))[1];
    tick(1020);
    frame(0);
    frame(COUNTDOWN_HUD.glideMs / 2);
    const midway = drawn(ones);
    tick(1000);
    expect(ones.dataset.countdownDigit).toBe("2");
    frame(9000);
    expect(drawn(ones)).toBe(midway);
    frame(9000 + COUNTDOWN_HUD.glideMs);
    expect(drawn(ones)).toBe(lineOf(2));
    tick(1000);
    cleanup();
    expect(frames.size).toBe(0);
  });

  it("CD4 reduced motion: digits switch at once, no twinkle, no transition, no burst", () => {
    useDeviceStore.setState({ reducedMotion: true });
    mountAt(TARGET - 62_000);
    const ones = digitsIn(unitOf("seconds"))[1];
    tick(1020);
    expect(frames.size).toBe(0);
    expect(drawn(ones)).toBe(lineOf(1));
    tick(1000);
    expect(part("numerals").dataset.countdownPulse).toBe("off");
    expect(hud().innerHTML).not.toMatch(/animation|transition:/);
    tick(60_000);
    expect(hud().dataset.countdownView).toBe("banner");
    expect(hud().querySelector("[data-countdown-burst]")).toBeNull();
  });

  it("CD4b the twinkle runs on HIGH and MEDIUM and is off on LOW", () => {
    for (const [qualityTier, on] of [["HIGH", true], ["MEDIUM", true], ["LOW", false]] as const) {
      useDeviceStore.setState({ qualityTier });
      mountAt(TARGET - 600_000);
      expect(hud().innerHTML.includes("countdown-twinkle"), qualityTier).toBe(on);
      cleanup();
    }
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

  it("CD9 (MFW-172) reports its phase on mount and on each change only", () => {
    vi.setSystemTime(TARGET - 61_000);
    const onPhase = vi.fn();
    render(<NewYearCountdown copy={COPY} targetAtMs={TARGET} timings={newYearCountdownConfig} onPhase={onPhase} fetch={pendingFetch} />);
    expect(onPhase.mock.calls).toEqual([["before", TARGET]]);
    tick(1_100);
    expect(onPhase.mock.calls).toEqual([["before", TARGET], ["final_minute", TARGET]]);
    tick(newYearCountdownConfig.finalMinuteMs);
    expect(onPhase.mock.calls.at(-1)).toEqual(["show", TARGET]);
    tick(newYearCountdownConfig.showMs);
    tick(newYearCountdownConfig.greetingEndMs);
    expect(onPhase.mock.calls.map((c) => c[0])).toEqual(["before", "final_minute", "show", "greeting", "after"]);
  });

  it("CD10 (MFW-172, MFW-179) the veil copies the horizon sky, and the plain zenith where the scene says the digits hang higher up", () => {
    mountAt(TARGET - 600_000);
    const veil = part("chip").querySelector("[data-countdown-veil]") as HTMLElement;
    expect(veil.className).toContain("[[data-countdown-sky=zenith]_&]:opacity-0");
    // The customizer shows the plaza wherever the visitor was.
    expect(veil.className).toContain("[[data-flow-state^=CUSTOMIZE]_&]:opacity-100!");
    // MFW-178: it goes while Find My is zoomed in (the scene section carries data-sky-zoom).
    expect(veil.parentElement!.className).toContain("[:root:has([data-sky-zoom=in])_&]:opacity-0!");
  });

  it("CD12 (MFW-180) the clock is faint and centred over the village in one row; the final minute and the greeting are neither", () => {
    const place = "max-xl:[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:left-";
    mountAt(TARGET - 600_000);
    expect(hud().className).toContain(place);
    expect(part("chip").style.opacity).toBe(String(COUNTDOWN_FAINT_OPACITY));
    expect(part("chip").className).toContain("[@media(min-height:30.01rem)]:[[data-flow-state^=SHARED]_&]:flex");
    for (const [name, at] of [["numerals", TARGET - 30_000], ["banner", TARGET + 5_000]] as const) {
      cleanup();
      mountAt(at);
      expect(hud().className).not.toContain(place);
      expect(part(name).style.opacity).toBe("");
    }
  });

  it("CD11 (MFW-179) the digits hang in a layer behind the HUD that the scene can move; the replay button is not in it", () => {
    vi.setSystemTime(TARGET + newYearCountdownConfig.greetingEndMs + 1_000);
    const skyRef = createRef<HTMLDivElement>();
    render(
      <NewYearCountdown
        copy={COPY}
        targetAtMs={TARGET}
        timings={newYearCountdownConfig}
        replay={{ eventClosesAtMs: TARGET + 86_400_000, exploring: true }}
        skyRef={skyRef}
        fetch={pendingFetch}
      />,
    );
    const layer = skyRef.current!;
    expect(layer).toContainElement(hud());
    expect(layer).not.toContainElement(screen.getByTestId("show-replay"));
    for (const c of ["pointer-events-none", "fixed", "inset-0", "-z-10", "[:root:has([data-sky-zoom=in])_&]:opacity-60"]) {
      expect(layer.className.split(" ")).toContain(c);
    }
  });

  it("CD8 never takes a touch; below the HUD column, clear of the zone navigator and the side panel; hidden under the wish dialog", () => {
    mountAt(TARGET - 600_000);
    const root = hud().className;
    expect(root).toContain("pointer-events-none");
    expect(root).toContain("absolute");
    expect(root).toContain("@container");
    expect(root).toContain("[--cd-top:max(18dvh,");
    expect(root).toContain("top-[var(--cd-top)]");
    expect(root).toContain("md:right-");
    expect(root).toContain("xl:left-");
    expect(root).toContain("[data-overlay-slot=top]:has(nav:not([hidden]))~*_&");
    expect(part("chip").className).toContain("[[data-flow-state^=WRITE]_&]:hidden");
  });
});

describe("the midnight show again (MFW-177, backlog 17.37)", () => {
  const AFTER = TARGET + newYearCountdownConfig.greetingEndMs;
  const CLOSES = TARGET + 5 * 86_400_000;
  const LENGTH_MS = newYearShowReplayConfig.leadMs + newYearCountdownConfig.showMs + newYearShowReplayConfig.greetingTailMs;
  const button = () => screen.queryByTestId("show-replay");
  const status = () => screen.getByRole("status").textContent;

  function open(nowMs: number, fetch: typeof globalThis.fetch = pendingFetch) {
    vi.setSystemTime(nowMs);
    const onPhase = vi.fn();
    const ui = (exploring: boolean) => (
      <NewYearCountdown
        copy={COPY}
        targetAtMs={TARGET}
        timings={newYearCountdownConfig}
        onPhase={onPhase}
        replay={{ eventClosesAtMs: CLOSES, exploring }}
        fetch={fetch}
      />
    );
    const view = render(ui(true));
    return { onPhase, view, explore: (on: boolean) => view.rerender(ui(on)) };
  }

  it("CDR1 the button comes when the real greeting ends and goes when the event closes", () => {
    open(AFTER - 2_000);
    expect(button()).toBeNull();
    tick(2_100);
    expect(button()).toHaveTextContent(COPY.replay);
    cleanup();
    for (const [at, shown] of [[TARGET - 5_000, false], [TARGET + 5_000, false], [CLOSES - 1_500, true], [CLOSES, false]] as const) {
      open(at);
      expect(button() !== null, String(at - TARGET)).toBe(shown);
      cleanup();
    }
    open(CLOSES - 1_500);
    fireEvent.click(button()!);
    tick(1_600);
    expect(button()).toBeNull();
    expect(hud().dataset.countdownPhase).toBe("after");
  });

  it("CDR2 a replay: 10 … 1, the burst, the greeting, then it ends by itself; the scene gets the same phases with a local midnight", () => {
    const { onPhase } = open(AFTER + 12_345);
    const real = onPhase.mock.calls.at(-1);
    expect(real).toEqual(["after", TARGET]);
    fireEvent.click(button()!);
    expect(button()).toHaveTextContent(COPY.stopReplay); // from the first second
    const midnight = Date.now() + newYearShowReplayConfig.leadMs;
    tick(50); // each number comes tickLateMs after its second
    for (let n = 10; n >= 1; n--) {
      expect(part("numerals").dataset.countdownValue).toBe(String(n));
      tick();
    }
    expect(hud().dataset.countdownPhase).toBe("show");
    expect(hud().querySelector("[data-countdown-burst]")).not.toBeNull();
    expect(part("banner").textContent).toBe(COPY.greeting);
    tick(newYearCountdownConfig.showMs);
    expect(hud().dataset.countdownPhase).toBe("greeting");
    tick(newYearShowReplayConfig.greetingTailMs);
    expect(hud().dataset.countdownPhase).toBe("after");
    expect(button()).toHaveTextContent(COPY.replay);
    expect(onPhase.mock.calls.slice(1)).toEqual([["final_minute", midnight], ["show", midnight], ["greeting", midnight], real]);
  });

  it("CDR3 stopping leaves no digits, no greeting and no replay timer; the button stays in place with its focus", () => {
    const { onPhase } = open(AFTER + 1_000);
    button()!.focus();
    const timers = vi.getTimerCount();
    fireEvent.click(button()!);
    expect(vi.getTimerCount()).toBe(timers + 1);
    expect(vi.getTimerCount()).toBe(timers + 1);
    tick(12_000);
    expect(hud().dataset.countdownPhase).toBe("show");
    fireEvent.click(button()!);
    expect(hud().dataset.countdownView).toBe("none");
    expect(hud().querySelector("[data-countdown-part], [data-countdown-burst]")).toBeNull();
    expect(status()).toBe("");
    expect(vi.getTimerCount()).toBe(timers);
    expect(onPhase.mock.calls.at(-1)).toEqual(["after", TARGET]);
    expect(document.activeElement).toBe(button());
    fireEvent.click(button()!); // and again, from the start
    expect(part("numerals").dataset.countdownValue).toBe("10");
  });

  it("CDR4 leaving the shared world stops it at once and hides the button; it does not come back by itself", () => {
    const { onPhase, explore } = open(AFTER + 1_000);
    fireEvent.click(button()!);
    tick(12_000);
    explore(false);
    expect(button()).toBeNull();
    expect(hud().dataset.countdownPhase).toBe("after");
    expect(onPhase.mock.calls.at(-1)).toEqual(["after", TARGET]);
    explore(true);
    expect(button()).toHaveTextContent(COPY.replay);
    expect(hud().dataset.countdownPhase).toBe("after");
  });

  it("CDR5 screen readers hear three lines in a whole replay, not the seconds", () => {
    open(AFTER + 1_000);
    const heard: string[] = [];
    fireEvent.click(button()!);
    for (let ms = 0; ms <= LENGTH_MS + 1_000; ms += 500) {
      if (status() !== heard.at(-1)) heard.push(status()!);
      tick(500);
    }
    expect(heard).toEqual(["อีก 10 วินาทีสู่ปี 2027", COPY.greeting, ""]);
  });

  it("CDR6 a replay starts no second time sync, and a real countdown that comes back wins", async () => {
    const fetch = vi.fn(pendingFetch);
    open(AFTER + 1_000, fetch);
    const calls = fetch.mock.calls.length;
    fireEvent.click(button()!);
    tick(30_000);
    expect(fetch).toHaveBeenCalledTimes(calls);
    vi.setSystemTime(TARGET - 3_600_000); // the clock is corrected: it is not midnight yet
    tick(1_100);
    expect(button()).toBeNull();
    expect(hud().dataset.countdownView).toBe("chip");
  });

  it("CDR7 a tab hidden during a replay does nothing; back too late, the replay is over", () => {
    open(AFTER + 1_000);
    fireEvent.click(button()!);
    tick(2_000);
    const hide = (v: "visible" | "hidden") => {
      setVisibility(v);
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
    };
    hide("hidden");
    expect(vi.getTimerCount()).toBe(0);
    tick(20_000);
    hide("visible");
    expect(hud().dataset.countdownPhase).toBe("show");
    hide("hidden");
    tick(LENGTH_MS);
    hide("visible");
    expect(hud().dataset.countdownPhase).toBe("after");
  });

  it("CDR8 reduced motion: the same still parts, no burst", () => {
    useDeviceStore.setState({ reducedMotion: true });
    open(AFTER + 1_000);
    fireEvent.click(button()!);
    expect(part("numerals").dataset.countdownPulse).toBe("off");
    tick(10_100);
    expect(part("banner")).not.toBeNull();
    expect(hud().querySelector("[data-countdown-burst]")).toBeNull();
  });
});
