/** Query parameter the page reads off production only (MFW-155). Server-only. */
export const PREVIEW_EVENT_QUERY_PARAM = "event";

/** DRAFT copy for the owner-only chooser (preview/staging only; spec silent on wording). */
export const PREVIEW_EVENT_CHOOSER_COPY = Object.freeze({
  summary: "DRAFT",
  summaryLabel: "DRAFT festival preview",
  formLabel: "Festival preview",
} as const);
