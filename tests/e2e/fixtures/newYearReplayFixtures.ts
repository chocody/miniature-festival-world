/** MFW-177: literals of the replay e2e, pinned to their app sources by tests/unit/new-year-replay-e2e-literals.test.ts. */
export const E2E_NEW_YEAR_REPLAY = {
  /** = NEW_YEAR_COPY.countdown.replay / .stopReplay, NEW_YEAR_COPY.create.cancel */
  start: "ดูโชว์เที่ยงคืนอีกครั้ง",
  stop: "หยุดโชว์",
  cancelCreate: "กลับไปดูท้องฟ้า",
  /** = newYearShowReplayConfig, newYearCountdownConfig.showMs */
  leadMs: 10_000,
  showMs: 60_000,
  greetingTailMs: 8_000,
  /** From the first launch to an open burst (e2e only). */
  openBurstMs: 1_300,
} as const;
