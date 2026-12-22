import { describe, expect, it } from "vitest";
import { newYearShowReplayConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_SHOOTING_STAR_TIMING as T } from "@/config/events/newYear.shootingStar.config";
import {
  createShootingStarSchedule,
  isShootingStarAllowed,
  setShootingStarGate,
  shootingStarDue,
  shootingStarSkipped,
  shootingStarStarted,
  type ShootingStarGates,
} from "./shootingStarSchedule";

const NOW = 1_800_000_000_000;
const QUIET: ShootingStarGates = { exploring: true, showRunning: false, popupOpen: false, wishOnItsWay: false, reducedMotion: false };
const [low, high] = [() => 0, () => 1];

describe("shooting star gates (MFW-176)", () => {
  it("SG1 only in the quiet shared world", () => {
    expect(isShootingStarAllowed(QUIET)).toBe(true);
    for (const off of [{ exploring: false }, { showRunning: true }, { popupOpen: true }, { wishOnItsWay: true }, { reducedMotion: true }]) {
      expect(isShootingStarAllowed({ ...QUIET, ...off })).toBe(false);
    }
  });
});

describe("shooting star schedule (MFW-176)", () => {
  it("SS1 the first one comes 15 to 30 s after the world opens, not before", () => {
    for (const [random, wait] of [[low, T.firstMs.min], [high, T.firstMs.max]] as const) {
      const s = createShootingStarSchedule();
      setShootingStarGate(s, true, NOW, random, T);
      expect(s.dueAtMs).toBe(NOW + wait);
      expect(shootingStarDue(s, NOW + wait - 1, random, T)).toBe("wait");
      expect(shootingStarDue(s, NOW + wait, random, T)).toBe("start");
    }
  });

  it("SS2 a gap follows each crossing; no room or a busy camera only puts it off", () => {
    const s = createShootingStarSchedule();
    setShootingStarGate(s, true, NOW, low, T);
    shootingStarStarted(s, NOW, low, T);
    expect(s.dueAtMs).toBe(NOW + T.gapMs.min);
    shootingStarStarted(s, NOW, high, T);
    expect(s.dueAtMs).toBe(NOW + T.gapMs.max);
    shootingStarSkipped(s, NOW, T);
    expect(s.dueAtMs).toBe(NOW + T.settleMs);
  });

  it("SS3 closed: nothing is due and nothing is saved up; after it opens one comes no sooner than the settle time", () => {
    const s = createShootingStarSchedule();
    setShootingStarGate(s, true, NOW, low, T);
    setShootingStarGate(s, false, NOW + 1_000, low, T);
    const hour = NOW + 3_600_000;
    expect(shootingStarDue(s, hour, low, T)).toBe("wait");
    setShootingStarGate(s, true, hour, low, T);
    expect(s.dueAtMs).toBe(hour + T.settleMs);
    expect(shootingStarDue(s, hour, low, T)).toBe("wait");
  });

  it("SS4 a short popup does not bring the next one forward or push it far back", () => {
    const s = createShootingStarSchedule();
    setShootingStarGate(s, true, NOW, low, T);
    shootingStarStarted(s, NOW, high, T);
    const due = s.dueAtMs;
    setShootingStarGate(s, false, NOW + 5_000, low, T);
    setShootingStarGate(s, true, NOW + 10_000, low, T);
    expect(s.dueAtMs).toBe(due);
    setShootingStarGate(s, true, NOW + 11_000, high, T); // already open
    expect(s.dueAtMs).toBe(due);
  });

  it("SS5 a timer that fires after a sleep starts nothing: the wait begins again", () => {
    const s = createShootingStarSchedule();
    setShootingStarGate(s, true, NOW, low, T);
    const late = s.dueAtMs + T.lateMs;
    expect(shootingStarDue({ ...s }, late, low, T)).toBe("start");
    expect(shootingStarDue(s, late + 1, low, T)).toBe("wait");
    expect(s.dueAtMs).toBe(late + 1 + T.firstMs.min);
  });

  it("SS6 a clock set back does not hold the next one for ever", () => {
    const s = createShootingStarSchedule();
    setShootingStarGate(s, true, NOW, low, T);
    setShootingStarGate(s, false, NOW, low, T);
    setShootingStarGate(s, true, NOW - 86_400_000, low, T);
    expect(s.dueAtMs).toBe(NOW - 86_400_000 + T.gapMs.max);
  });

  it("SS7 config: seen within one to two minutes, and never in the greeting a replay ends with", () => {
    expect(T.firstMs.max).toBeLessThan(60_000);
    expect(T.gapMs.max).toBeLessThan(120_000);
    expect(T.settleMs).toBeGreaterThan(newYearShowReplayConfig.greetingTailMs);
  });
});
