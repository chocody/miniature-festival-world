import { PREVIEW_EVENT_CHOOSER_COPY, PREVIEW_EVENT_QUERY_PARAM } from "@/config/previewEventChooser.config";
import type { PreviewChooserModel } from "@/core/events/previewChooser";
import { UI_CLASSES } from "./uiClasses";

export interface PreviewEventChooserProps {
  readonly chooser: PreviewChooserModel;
}

/** MFW-174: the chip is wider than its 44 px column but ends before the zone navigator beside it, at every width. */
export const PREVIEW_EVENT_CHOOSER_CLASSES: Readonly<{ root: string; summary: string; menu: string }> = Object.freeze({
  root: "relative w-11",
  summary:
    "inline-flex min-h-11 min-w-11 w-max cursor-pointer list-none items-center justify-center rounded-full border border-line bg-paper px-1 text-caption font-semibold text-ink shadow-float [&::-webkit-details-marker]:hidden",
  menu: "absolute top-full left-0 z-10 mt-2 flex w-max flex-col gap-2 rounded-card bg-veil p-2 shadow-float",
});

/**
 * The festival chooser (MFW-155; on production too since MFW-159). A Server Component with zero client JS:
 * a GET form reloads `/?event=<id>` so the server re-resolves.
 */
export function PreviewEventChooser({ chooser }: PreviewEventChooserProps) {
  if (chooser.options.length === 0) return null;
  const classes = PREVIEW_EVENT_CHOOSER_CLASSES;
  return (
    <details data-testid="preview-event-chooser" className={classes.root}>
      <summary aria-label={PREVIEW_EVENT_CHOOSER_COPY.summaryLabel} className={classes.summary}>
        {PREVIEW_EVENT_CHOOSER_COPY.summary}
      </summary>
      <form action="/" method="get" aria-label={PREVIEW_EVENT_CHOOSER_COPY.formLabel} className={classes.menu}>
        {chooser.options.map((o) => (
          <button
            key={o.eventId}
            type="submit"
            name={PREVIEW_EVENT_QUERY_PARAM}
            value={o.eventId}
            data-event-id={o.eventId}
            aria-current={o.current ? "true" : undefined}
            className={`${UI_CLASSES.chip} ${o.current ? UI_CLASSES.chipOn : UI_CLASSES.chipOff}`}
          >
            {o.nameTh}
          </button>
        ))}
      </form>
    </details>
  );
}
