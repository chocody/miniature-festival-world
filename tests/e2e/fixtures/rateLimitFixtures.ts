/** Duplicated literals (do not import src/ into Playwright): checked by tests/unit/rate-limit-e2e-fixtures.test.ts. */
export const E2E_RETRY_AFTER_SECONDS = 3;
/** Technical (test only): extra wait on slow CI runners after the Retry-After window before the control must be enabled. */
export const E2E_COOLDOWN_MARGIN_MS = 5_000;
export const E2E_LOY_RATE_LIMITED_RELEASE = "รอสักครู่นะ แล้วกดปล่อยกระทงอีกครั้ง"; // = RITUAL_COPY.errors.rate_limited
export const E2E_CHRISTMAS_RATE_LIMITED_RELEASE = "รอสักครู่นะ แล้วกดแขวนของประดับอีกครั้ง"; // = CHRISTMAS_COPY.ritual.errors.rate_limited
export const E2E_RATE_LIMITED_REPORT = "รอสักครู่นะ แล้วลองส่งรายงานอีกครั้ง"; // = INSPECT_POPUP_COPY.reportRateLimited
export const E2E_REPORT_RETRY = "ลองอีกครั้ง"; // = INSPECT_POPUP_COPY.reportRetry
export const E2E_CHRISTMAS_HANG_BUTTON = "แขวนของประดับ"; // = CHRISTMAS_COPY.ritual.releaseButton
export const E2E_CHRISTMAS_WISH_TEXT_LABEL = "คำอธิษฐานหรือคำอวยพร"; // = CHRISTMAS_COPY.wish.textLabel
export const E2E_CHRISTMAS_NEXT = "ถัดไป"; // = CHRISTMAS_COPY.customizer.done = CHRISTMAS_COPY.wish.submit
