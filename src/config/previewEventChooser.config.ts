/** Query parameter the page reads for the festival chooser (MFW-155; production too since MFW-159). Server-only. */
export const PREVIEW_EVENT_QUERY_PARAM = "event";

/** DRAFT Thai copy for the festival chooser, public since MFW-159 (spec silent on wording; the owner reviews it). */
export const PREVIEW_EVENT_CHOOSER_COPY = Object.freeze({
  summary: "เทศกาล",
  summaryLabel: "เลือกเทศกาล",
  formLabel: "เลือกเทศกาล",
} as const);
