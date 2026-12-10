import { describeFestivalWindow, type ActiveEventResolution } from "@/core/events";
import type { PreviewChooserModel } from "@/core/events/previewChooser";
import { FlowRoot } from "./FlowRoot";
import { NoActiveEventScreen } from "./NoActiveEventScreen";
import { PreviewEventChooser } from "./PreviewEventChooser";

export interface ActiveEventViewProps {
  readonly resolution: ActiveEventResolution;
  /** The festival chooser (MFW-155), on every deployment since MFW-159; null renders none. */
  readonly chooser?: PreviewChooserModel | null;
  /** Countdown target, epoch ms, resolved per request on the server (MFW-146). Forwarded when an event is active. */
  readonly countdownTargetAtMs?: number;
}

/** Opens straight into the active event, or the calm screen when none is on (MFW-53). */
export function ActiveEventView({ resolution, chooser = null, countdownTargetAtMs }: ActiveEventViewProps) {
  const picker = chooser === null ? null : <PreviewEventChooser chooser={chooser} />;
  // Active: the chooser is rendered inside FlowRoot's HUD corner column (shares the overlay stacking context, so
  // panels and dialogs cover it). It is a server-rendered node passed as a prop, so no client file imports it.
  if (resolution.kind === "active") return <FlowRoot eventId={resolution.eventId} chooser={picker} countdownTargetAtMs={countdownTargetAtMs} />;
  return (
    <>
      <NoActiveEventScreen
        festival={resolution.nearest === null ? null : describeFestivalWindow(resolution.nearest)}
      />
      {picker !== null && (
        <div className="fixed top-[max(var(--spacing-gutter),env(safe-area-inset-top))] left-[max(var(--spacing-gutter),env(safe-area-inset-left))] z-10">
          {picker}
        </div>
      )}
    </>
  );
}
